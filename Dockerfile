# Serwer używa wyłącznie biblioteki standardowej Pythona (bez pip install).
FROM python:3-slim
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 HOST=0.0.0.0 PORT=8791
WORKDIR /app
COPY serwer/ serwer/
COPY mockup/ mockup/
RUN useradd --create-home --uid 10001 memerytura && chown -R memerytura /app
USER memerytura
EXPOSE 8791
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD python3 -c "import os,urllib.request;urllib.request.urlopen('http://127.0.0.1:%s/api/health' % os.environ.get('PORT','8791'),timeout=4)"
CMD ["python3", "serwer/server.py"]
