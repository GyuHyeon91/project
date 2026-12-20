# syntax=docker/dockerfile:1

FROM node:20-alpine AS frontend-build
WORKDIR /app/frontend
COPY 03_소스/frontend/package*.json ./
RUN npm ci
COPY 03_소스/frontend/ ./
RUN npm run build

FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PORT=8000
WORKDIR /app

# Python deps
COPY 03_소스/backend/requirements.txt /app/03_소스/backend/requirements.txt
RUN pip install --no-cache-dir -r /app/03_소스/backend/requirements.txt

# App source + datasets
COPY 03_소스/backend /app/03_소스/backend
COPY 04_데이터셋 /app/04_데이터셋
COPY --from=frontend-build /app/frontend/dist /app/03_소스/frontend/dist

WORKDIR /app/03_소스/backend
EXPOSE 8000
CMD ["sh", "-c", "python -m uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
