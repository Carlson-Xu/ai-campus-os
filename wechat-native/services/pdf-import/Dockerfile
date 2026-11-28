FROM python:3.11-slim
WORKDIR /srv/pdf
COPY requirements.txt .
RUN pip install --no-cache-dir --only-binary=:all: -r requirements.txt
COPY extract.py server.py ./
ENV HOST=0.0.0.0 PORT=8080 PYTHONDONTWRITEBYTECODE=1
USER 65534:65534
EXPOSE 8080
CMD ["python","server.py"]
