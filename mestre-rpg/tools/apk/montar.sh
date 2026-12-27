#!/usr/bin/env bash
# Monta o APK de teste: o jogo inteiro dentro do celular, sem servidor e sem internet.
# Uso: npm run apk            -> dist/mestre-rpg-teste.apk
#      DEPURAR=1 npm run apk  -> dist/mestre-rpg-depurar.apk (inspecionável por adb; não distribuir)
#      QUALIDADE=90 npm run apk -> imagens melhores, arquivo maior (padrão 75, para caber em 30 MB)
# Precisa de Java 17, Android SDK (build-tools 36.1.0, platform 34), Python com Pillow (PYTHON=...) e npm ci.
# A chave que assina fica fora do projeto. Perdeu a chave: o Android recusa atualizar, só desinstalando (e a partida salva some).
set -euo pipefail
cd "$(dirname "$0")/../.."
SDK="${ANDROID_HOME:-$HOME/Android/Sdk}"; BT="$SDK/build-tools/36.1.0"; JAR="$SDK/platforms/android-34/android.jar"
CHAVE="${CHAVE:-$HOME/Documentos/cofre-claude/mestre-rpg-teste.jks}"; SENHA="${CHAVE%.jks}.senha"
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
A="$T/assets"; mkdir -p "$A/web" "$A/arte" "$T"/{classes,gen,dex} dist

if [ ! -f "$CHAVE" ]; then
  (umask 077; head -c 24 /dev/urandom | base64 | tr -d '/+=' > "$SENHA"
   keytool -genkeypair -keystore "$CHAVE" -storepass:file "$SENHA" -alias mestre -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Mestre RPG teste" 2>/dev/null)
fi

# Jogo: a mesma pasta web/, com as regras e a campanha compiladas em local.js
cp web/index.html web/app.js web/estilo.css "$A/web/"
npx esbuild web/local.ts --bundle --format=iife --minify --target=chrome90 --outfile="$A/web/local.js" --log-level=warning
# Arte: só o que o jogo abre (ver tools/apk/arte.py)
python3 tools/apk/arte.py | tar -C content/art -cf - -T - | tar -C "$A/arte" -xf -
"${PYTHON:-python3}" tools/apk/comprimir.py "$A/arte" "${QUALIDADE:-75}"

# Ícone, saído da própria arte
mkdir -p "$T/res/mipmap-xxxhdpi" "$T/res/mipmap-anydpi-v26" "$T/res/values"
"${PYTHON:-python3}" - "$T/res/mipmap-xxxhdpi" <<'P'
import sys
from PIL import Image
c = Image.open("content/art/biblioteca/cena/santuario.webp").convert("RGB"); l = min(c.size)
f = c.crop(((c.width - l) // 2, (c.height - l) // 2, (c.width + l) // 2, (c.height + l) // 2)).resize((432, 432), Image.LANCZOS)
f.save(sys.argv[1] + "/icone_fundo.png"); f.crop((60, 60, 372, 372)).resize((192, 192), Image.LANCZOS).save(sys.argv[1] + "/icone.png")
P
echo '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android"><background android:drawable="@mipmap/icone_fundo"/><foreground android:drawable="@android:color/transparent"/></adaptive-icon>' > "$T/res/mipmap-anydpi-v26/icone.xml"
echo '<resources><style name="Tema" parent="@android:style/Theme.Material.NoActionBar"><item name="android:windowBackground">#ff15181e</item><item name="android:colorBackground">#ff15181e</item><item name="android:statusBarColor">#ff15181e</item><item name="android:navigationBarColor">#ff15181e</item></style></resources>' > "$T/res/values/tema.xml"
sed -i 's|<item name="android:colorBackground">#ff15181e</item>||' "$T/res/values/tema.xml" # caixas de confirmação com o cinza do sistema

CODIGO="$(git rev-list --count HEAD)"; NOME=mestre-rpg-teste; [ -n "${DEPURAR:-}" ] && NOME=mestre-rpg-depurar
"$BT/aapt2" compile --dir "$T/res" -o "$T/res.zip"
"$BT/aapt2" link -o "$T/a.apk" -I "$JAR" --manifest tools/apk/AndroidManifest.xml -A "$A" --java "$T/gen" --min-sdk-version 26 --target-sdk-version 34 \
  --version-code "$CODIGO" --version-name "0.2-teste.$CODIGO" -0 webp -0 png ${DEPURAR:+--debug-mode} "$T/res.zip"
javac -nowarn -Xlint:-options -source 8 -target 8 -bootclasspath "$JAR:$BT/core-lambda-stubs.jar" -d "$T/classes" $(find tools/apk/src "$T/gen" -name '*.java')
"$BT/d8" --release --min-api 26 --lib "$JAR" --output "$T/dex" $(find "$T/classes" -name '*.class')
(cd "$T/dex" && zip -qj ../a.apk classes.dex)
"$BT/zipalign" -f -p 4 "$T/a.apk" "$T/b.apk"
"$BT/apksigner" sign --ks "$CHAVE" --ks-pass "file:$SENHA" --out "dist/$NOME.apk" "$T/b.apk"
rm -f "dist/$NOME.apk.idsig"; "$BT/apksigner" verify "dist/$NOME.apk"
ls -lh "dist/$NOME.apk"
