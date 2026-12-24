.PHONY: install seed run test eval eval-reference eval-adversarial frontend
PY ?= python

install:
	$(PY) -m pip install -r backend/requirements.txt
	cd frontend && npm install

seed:
	cd backend && $(PY) -m scripts.seed

run:
	cd backend && $(PY) -m uvicorn app.main:app --reload --port 8000

test:
	cd backend && $(PY) -m pytest -q

# Real LLM: needs the server running with LLM_API_KEY set.
eval:
	$(PY) evals/run_evals.py --base-url http://127.0.0.1:8000

# No LLM key needed: scripted policies exercise the harness and the server-side guardrails.
eval-reference:
	$(PY) evals/run_evals.py --policy reference --out evals

eval-adversarial:
	$(PY) evals/run_evals.py --policy adversarial --out evals/adversarial

frontend:
	cd frontend && npm run dev
