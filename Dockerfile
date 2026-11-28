FROM mono:6.12

LABEL org.opencontainers.image.title="Studio Player Community" \
      org.opencontainers.image.description="Reproductor y comunidad de videos cortos con cuentas"

WORKDIR /app
COPY . /app/

ENV PORT=8080 \
    STUDIOPLAYER_DATA_DIR=/storage/data \
    STUDIOPLAYER_UPLOADS_DIR=/storage/uploads

RUN mkdir -p /storage/data /storage/uploads

EXPOSE 8080

CMD ["mono", "/app/ServidorStudioPlayer.exe", "--public"]
