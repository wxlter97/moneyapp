#!/bin/sh
# Instala la versión de prueba en el iPhone conectado por cable, con una cuenta
# gratuita de Apple. La firma dura 7 días y la renueva sola ~/projects/apps-iphone.
set -e
cd "$(dirname "$0")/.."
export LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8 APP_VARIANT=prueba
# Pública: es la misma que lleva la web. Se puede apuntar a otro servidor.
export EXPO_PUBLIC_API_URL="${IPHONE_API_URL:-https://budget-api-880331562267.us-east1.run.app/api/v1}"

# Con el iPhone conectado, Xcode abierto copia ~13 GB de datos de depuración.
if pgrep -x Xcode >/dev/null; then echo "Cierra Xcode antes de seguir."; exit 1; fi
if [ "$(df -m "$HOME" | awk 'END{print $4}')" -lt 6000 ]; then
  echo "Hacen falta al menos 6 GB libres."; exit 1
fi

# También lista los simuladores: sólo sirve uno físico.
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
xcrun devicectl list devices --json-output "$TMP/d.json" >/dev/null
set -- $(node -e '
  const ds = JSON.parse(require("fs").readFileSync(process.argv[1])).result.devices;
  const d = ds.find((x) => x.hardwareProperties.platform === "iOS" && x.hardwareProperties.reality === "physical" && x.connectionProperties.pairingState === "paired");
  if (d) console.log(d.identifier, d.hardwareProperties.udid);
' "$TMP/d.json")
[ -n "$2" ] || { echo "No veo ningún iPhone emparejado: conéctalo, desbloquéalo y toca «Confiar»."; exit 1; }
TEAM=$(security find-certificate -p -c "Apple Development" | openssl x509 -noout -subject -nameopt multiline | awk '/organizationalUnitName/{print $3}')
[ -n "$TEAM" ] || { echo "Falta el certificado: Xcode > Settings > Accounts > Manage Certificates."; exit 1; }

export APPLE_TEAM_ID="$TEAM"
npx expo prebuild --platform ios --clean

# Release: el código va dentro de la app, así que abre sin la Mac.
compilar() {
  xcodebuild -quiet -workspace ios/porksupuesto.xcworkspace -scheme porksupuesto \
    -configuration Release -derivedDataPath "$TMP/dd" DEVELOPMENT_TEAM="$TEAM" \
    CODE_SIGN_STYLE=Automatic COMPILER_INDEX_STORE_ENABLE=NO SENTRY_DISABLE_AUTO_UPLOAD=true \
    -allowProvisioningUpdates "$@" build
}
# El registro del iPhone en la cuenta gratuita también caduca: si la firma falla,
# se compila apuntando al teléfono para registrarlo otra vez.
compilar -destination generic/platform=iOS ||
  compilar -destination "id=$2" -allowProvisioningDeviceRegistration

# Guarda la compilación, la firma por 7 días y la instala; desde ahí se renueva sola.
"$HOME/projects/apps-iphone/firmar.py" instalar "$TMP/dd/Build/Products/Release-iphoneos/porksupuesto.app"
echo "Instalada. Si no abre: Ajustes > General > VPN y gestión de dispositivos > confiar."
