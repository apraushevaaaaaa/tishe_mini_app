FROM python:3.12-slim
WORKDIR /app
RUN pip install --no-cache-dir "Pillow>=12.2,<14"
RUN useradd --system --uid 10001 --user-group --home-dir /app tishe && mkdir /data && chown tishe:tishe /data
COPY --chown=tishe:tishe server.py photos.py moderate.py catalog.json survey.py survey.json ./
COPY --chown=tishe:tishe public/ public/
ENV TISHE_DB=/data/tishe.db PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
USER tishe
RUN python3 -c "from zoneinfo import ZoneInfo; ZoneInfo('Europe/Moscow'); import server; assert (server.ROOT / 'index.html').read_text()"
EXPOSE 3000
VOLUME /data
CMD ["python3","server.py"]
