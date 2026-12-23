#!/bin/sh
# Instala la versión de prueba en un iPhone conectado por cable, con una cuenta
# gratuita de Apple. Caduca a los 7 días: se vuelve a ejecutar para renovarla.
#   npm run iphone                    -> en el iPhone
#   npm run iphone -- "iPhone 17"     -> en ese simulador
set -e
cd "$(dirname "$0")/.."
export APP_VARIANT=prueba
# Pública: es la misma que lleva la web. Se puede apuntar a otro servidor.
export EXPO_PUBLIC_API_URL="${IPHONE_API_URL:-https://budget-api-880331562267.us-east1.run.app/api/v1}"
npx expo prebuild --platform ios --clean
# Release: el código va dentro de la app, así que abre sin la Mac.
if [ -n "$1" ]; then
  npx expo run:ios --configuration Release --no-bundler --device "$1"
else
  npx expo run:ios --configuration Release --no-bundler --device
fi
