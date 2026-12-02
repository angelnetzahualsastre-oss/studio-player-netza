FROM mono:6.12

LABEL org.opencontainers.image.title="Studio Player Community" \
      org.opencontainers.image.description="Reproductor y comunidad de videos cortos con cuentas"

WORKDIR /app
COPY . /app/

ENV PORT=8080 \
    STUDIOPLAYER_DATA_DIR=/tmp/data \
    STUDIOPLAYER_UPLOADS_DIR=/tmp/uploads

RUN mkdir -p /tmp/data /tmp/uploads

EXPOSE 8080

CMD ["mono", "/app/ServidorStudioPlayer.exe", "--public"]
