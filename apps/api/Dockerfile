FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app

COPY apps/api/pyproject.toml ./
COPY apps/api/src ./src

RUN pip install --no-cache-dir .

EXPOSE 8000

CMD ["uvicorn", "cotegov_api.main:app", "--host", "0.0.0.0", "--port", "8000", "--reload"]
