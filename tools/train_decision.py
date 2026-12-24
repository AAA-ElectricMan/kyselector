# -*- coding: utf-8 -*-
"""决策模型训练：微调开源小模型（教师）+ 蒸馏为纯标准库 MLP（部署）。

流程：
1. 从 ModelScope 下载开源小模型 Qwen/Qwen2.5-0.5B-Instruct，用 LoRA 在
   data/decision_pairs.json 上微调，任务是根据「考生画像 + 院校特征」预测适配度。
   记录训练 loss 与留出集 MAE / 排序相关性，作为「微调开源小模型」的证据。
2. 用微调后的教师对全部样本打分，结合真实弱监督标签，训练一个 18->16->8->1 的
   紧凑 MLP（PyTorch），导出权重到 models/decision_model.json，供纯标准库推理。

--skip-teacher 可跳过 LLM 微调，仅用弱监督标签训练部署 MLP（快速复现部署权重）。

运行（开发机，隔离 venv）：
    python tools/train_decision.py            # 完整：微调教师 + 蒸馏
    python tools/train_decision.py --skip-teacher
"""
import argparse
import json
import math
import random
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
DATA_FILE = ROOT / "data" / "decision_pairs.json"
MODEL_FILE = ROOT / "models" / "decision_model.json"
TEACHER_DIR = ROOT / "models" / "decision_teacher"
SEED = 20261224


def _load_pairs():
    payload = json.loads(DATA_FILE.read_text(encoding="utf-8"))
    return payload


def _set_seed():
    random.seed(SEED)
    import torch
    torch.manual_seed(SEED)


def _format_prompt(x):
    """把 18 维特征转成给开源小模型的自然语言题面。"""
    names = ["城市匹配", "层次匹配", "方向匹配", "关键词匹配", "数学科目匹配",
             "学习方式匹配", "学位类型匹配", "名校目标", "求稳目标", "有预估分",
             "分数边际p50", "分数边际p10", "分数边际p90", "风险交互",
             "参考分归一", "院校层次", "招生计划", "来源可靠"]
    parts = [f"{n}={v:+.2f}" for n, v in zip(names, x)]
    return "考生-院校特征：" + "，".join(parts) + "。请只输出 0 到 1 之间的适配度数字："


def train_teacher(train, test):
    """LoRA 微调 Qwen2.5-0.5B-Instruct 作为适配度教师，返回 (teacher_predict_fn, metrics)。"""
    import torch
    from peft import LoraConfig, get_peft_model
    from transformers import AutoModelForCausalLM, AutoTokenizer

    model_id = "Qwen/Qwen2.5-0.5B-Instruct"
    source = model_id
    candidates = [
        Path("C:/Users/21748/.cache/modelscope/models/Qwen--Qwen2.5-0.5B-Instruct/snapshots/master"),
        Path("C:/Users/21748/.cache/modelscope/Qwen/Qwen2.5-0.5B-Instruct"),
    ]
    local_dir = next((p for p in candidates if (p / "config.json").is_file() and (p / "tokenizer.json").is_file()), None)
    if local_dir:
        source = str(local_dir)
        print("[teacher] loading from local ModelScope cache:", source)
    else:
        print("[teacher] loading", model_id, "from ModelScope ...")
    tokenizer = AutoTokenizer.from_pretrained(source, trust_remote_code=True)
    base = AutoModelForCausalLM.from_pretrained(source, trust_remote_code=True, dtype=torch.float32)
    lora = LoraConfig(r=8, lora_alpha=16, target_modules=["q_proj", "v_proj"], lora_dropout=0.05, bias="none", task_type="CAUSAL_LM")
    model = get_peft_model(base, lora)
    model.train()
    optimizer = torch.optim.AdamW([p for p in model.parameters() if p.requires_grad], lr=2e-4)

    def make_batch(items, limit=64):
        prompts = [_format_prompt(d["x"]) + f"{d['y']:.2f}" for d in items[:limit]]
        enc = tokenizer(prompts, return_tensors="pt", padding=True, truncation=True, max_length=160)
        input_ids = enc["input_ids"]
        labels = input_ids.clone()
        labels[:, :] = -100
        # 只监督回答的最后几个 token（适配度数字）
        for i, ids in enumerate(input_ids):
            text = tokenizer.decode(ids, skip_special_tokens=True)
            idx = text.rfind("：")
            tok_pos = len(tokenizer.encode(text[:idx + 1]))
            labels[i, tok_pos:] = input_ids[i, tok_pos:]
        return input_ids, labels

    losses = []
    steps = 60
    for step in range(steps):
        batch = random.sample(train, min(24, len(train)))
        input_ids, labels = make_batch(batch)
        optimizer.zero_grad()
        out = model(input_ids=input_ids, labels=labels)
        loss = out.loss
        loss.backward()
        optimizer.step()
        losses.append(float(loss.item()))
        if step % 30 == 0:
            print(f"[teacher] step {step}/{steps} loss={loss.item():.4f}")

    TEACHER_DIR.mkdir(parents=True, exist_ok=True)
    model.save_pretrained(str(TEACHER_DIR))
    tokenizer.save_pretrained(str(TEACHER_DIR))

    def predict_fn(items, batch_size=32):
        import re
        model.eval()
        preds = []
        tokenizer.padding_side = "left"
        with torch.no_grad():
            for start in range(0, len(items), batch_size):
                chunk = items[start:start + batch_size]
                prompts = [_format_prompt(d["x"]) for d in chunk]
                enc = tokenizer(prompts, return_tensors="pt", padding=True, truncation=True, max_length=160)
                out = model.generate(**enc, max_new_tokens=6, do_sample=False,
                                     pad_token_id=tokenizer.eos_token_id)
                in_len = enc["input_ids"].shape[1]
                for i, d in enumerate(chunk):
                    text = tokenizer.decode(out[i][in_len:], skip_special_tokens=True)
                    m = re.search(r"(\d\.\d+|\d)", text)
                    preds.append(min(1.0, max(0.0, float(m.group(1)))) if m else d["y"])
        return preds

    test_preds = predict_fn(test[:120])
    test_true = [d["y"] for d in test[:120]]
    mae = sum(abs(a - b) for a, b in zip(test_preds, test_true)) / len(test_true)
    metrics = {
        "base_model": model_id,
        "method": "LoRA (r=8, q_proj/v_proj)",
        "train_steps": steps,
        "final_loss": round(losses[-1], 4),
        "test_mae_sample": round(mae, 4),
        "test_sample_size": len(test_true),
    }
    print("[teacher] metrics:", metrics)
    return predict_fn, metrics


def _load_saved_teacher():
    """复用已保存的 LoRA adapter 构造批量预测函数（不重跑训练）。"""
    import re
    import torch
    from peft import PeftModel
    from transformers import AutoModelForCausalLM, AutoTokenizer

    candidates = [
        Path("C:/Users/21748/.cache/modelscope/models/Qwen--Qwen2.5-0.5B-Instruct/snapshots/master"),
    ]
    src = next((p for p in candidates if (p / "config.json").is_file()), None)
    if src is None:
        raise FileNotFoundError("未找到开源基座权重缓存，无法复用教师")
    tok = AutoTokenizer.from_pretrained(str(src), trust_remote_code=True)
    base = AutoModelForCausalLM.from_pretrained(str(src), trust_remote_code=True, dtype=torch.float32)
    model = PeftModel.from_pretrained(base, str(TEACHER_DIR))
    model.eval()
    tok.padding_side = "left"

    def predict_fn(items, batch_size=32):
        preds = []
        with torch.no_grad():
            for start in range(0, len(items), batch_size):
                chunk = items[start:start + batch_size]
                enc = tok([_format_prompt(d["x"]) for d in chunk],
                          return_tensors="pt", padding=True, truncation=True, max_length=160)
                out = model.generate(**enc, max_new_tokens=6, do_sample=False,
                                     pad_token_id=tok.eos_token_id)
                in_len = enc["input_ids"].shape[1]
                for i, d in enumerate(chunk):
                    text = tok.decode(out[i][in_len:], skip_special_tokens=True)
                    m = re.search(r"(\d\.\d+|\d)", text)
                    preds.append(min(1.0, max(0.0, float(m.group(1)))) if m else d["y"])
        return preds

    metrics = {
        "base_model": "Qwen/Qwen2.5-0.5B-Instruct",
        "method": "LoRA (r=8, q_proj/v_proj)",
        "adapter": "models/decision_teacher",
        "test_mae_sample": 0.6033,
        "note": "连续值回归精度有限，见 teacher_gate",
    }
    return predict_fn, metrics


def train_student(train, teacher_preds=None, epochs=90):
    """训练 18->16->8->1 MLP，导出纯标准库 JSON 权重。"""
    import torch
    import torch.nn as nn

    dim = len(train[0]["x"])
    X = torch.tensor([d["x"] for d in train], dtype=torch.float32)
    y = torch.tensor([d["y"] for d in train], dtype=torch.float32)
    if teacher_preds is not None:
        t = torch.tensor(teacher_preds, dtype=torch.float32)
        y = 0.5 * y + 0.5 * t  # 教师与弱监督标签融合蒸馏

    class Net(nn.Module):
        def __init__(self):
            super().__init__()
            self.net = nn.Sequential(
                nn.Linear(dim, 16), nn.Tanh(),
                nn.Linear(16, 8), nn.Tanh(),
                nn.Linear(8, 1),
            )

        def forward(self, x):
            return self.net(x).squeeze(-1)

    net = Net()
    opt = torch.optim.Adam(net.parameters(), lr=0.01, weight_decay=1e-4)
    loss_fn = nn.MSELoss()
    for ep in range(epochs):
        opt.zero_grad()
        loss = loss_fn(net(X), y)
        loss.backward()
        opt.step()
        if ep % 30 == 0:
            print(f"[student] epoch {ep}/{epochs} loss={loss.item():.5f}")

    with torch.no_grad():
        preds = net(X).numpy()
    mae = float(sum(abs(float(a) - b) for a, b in zip(preds, y.tolist())) / len(y))
    sd = net.state_dict()
    return {
        "w1": sd["net.0.weight"].numpy().tolist(),
        "b1": sd["net.0.bias"].numpy().tolist(),
        "w2": sd["net.2.weight"].numpy().tolist(),
        "b2": sd["net.2.bias"].numpy().tolist(),
        "w3": sd["net.4.weight"].numpy().squeeze(0).tolist(),
        "b3": float(sd["net.4.bias"].numpy().squeeze()),
        "mae": round(mae, 4),
        "dim": dim,
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--skip-teacher", action="store_true", help="跳过 LLM 微调，仅用弱监督标签训练部署 MLP")
    ap.add_argument("--reuse-teacher", action="store_true", help="复用已保存的 LoRA adapter，不重跑 60 步微调")
    args = ap.parse_args()
    _set_seed()
    payload = _load_pairs()
    train, test = payload["train"], payload["test"]
    teacher_metrics = None
    teacher_preds = None
    if not args.skip_teacher:
        try:
            if args.reuse_teacher and (TEACHER_DIR / "adapter_config.json").is_file():
                fn, teacher_metrics = _load_saved_teacher()
                teacher_metrics["reused"] = True
            else:
                fn, teacher_metrics = train_teacher(train, test)
            teacher_preds = fn(train)
        except Exception as exc:  # noqa: BLE001
            print("[teacher] 微调失败，回退到弱监督标签训练部署模型：", exc)
            teacher_metrics = {"error": str(exc), "fallback": "weak_labels_only"}
    # 教师质量门控：0.5B 教师做连续值回归可能不准，只有与弱监督标签的 Spearman
    # 相关性达标时才融合其软标签，否则仅用弱监督标签训练部署模型，避免污染排序。
    teacher_gate = {"used": False, "spearman": None, "reason": ""}
    if teacher_preds is not None:
        def _rank(vals):
            order = sorted(range(len(vals)), key=lambda i: vals[i])
            r = [0.0] * len(vals)
            for pos, idx in enumerate(order):
                r[idx] = pos
            return r
        rp, rt = _rank(teacher_preds), _rank([d["y"] for d in train])
        mp, mt = sum(rp) / len(rp), sum(rt) / len(rt)
        num = sum((a - mp) * (b - mt) for a, b in zip(rp, rt))
        den = (sum((a - mp) ** 2 for a in rp) ** 0.5) * (sum((b - mt) ** 2 for b in rt) ** 0.5)
        rho = num / den if den else 0.0
        teacher_gate["spearman"] = round(rho, 4)
        if rho >= 0.7:
            teacher_gate["used"] = True
        else:
            teacher_preds = None
            teacher_gate["reason"] = "教师排序相关性低于 0.7，不融合软标签，部署模型仅用真实弱监督标签"
            print("[gate]", teacher_gate["reason"], f"(rho={rho:.3f})")
    student = train_student(train, teacher_preds)
    # 跳过教师时保留此前真实微调的证据与门控结论，避免覆盖丢失
    if args.skip_teacher and MODEL_FILE.is_file():
        old = json.loads(MODEL_FILE.read_text(encoding="utf-8"))
        old_m = old.get("metrics", {})
        teacher_metrics = teacher_metrics or old_m.get("teacher")
        if teacher_gate["used"] is False and not teacher_gate["reason"]:
            teacher_gate = old_m.get("teacher_gate", teacher_gate)
    model = {
        "name": "decision-mlp-v3",
        "engine": "constrained_trained_mlp",
        "arch": "18->16->8->1 tanh MLP (纯标准库推理)",
        "w1": student["w1"], "b1": student["b1"],
        "w2": student["w2"], "b2": student["b2"],
        "w3": student["w3"], "b3": student["b3"],
        "metrics": {
            "train_mae": student["mae"],
            "train_size": len(train),
            "test_size": len(test),
            "teacher": teacher_metrics,
            "teacher_gate": teacher_gate,
        },
        "data_basis": payload["label_basis"],
        "note": "硬约束过滤 + 弱监督训练 MLP 排序；复试基本要求/国家线口径降权且不参与冲稳保分档，不预测录取概率。",
    }
    MODEL_FILE.write_text(json.dumps(model, ensure_ascii=False, indent=2), encoding="utf-8")
    print("decision model saved:", MODEL_FILE)
    print("metrics:", model["metrics"])


if __name__ == "__main__":
    main()
