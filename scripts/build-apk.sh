#!/usr/bin/env bash
set -euo pipefail

project=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
sdk=${ANDROID_SDK_ROOT:-${ANDROID_HOME:-}}
: "${sdk:?Set ANDROID_HOME to the Android SDK}"
output=${1:-"$project/android/app/build/sdk/LAN-Game-Hub-debug.apk"}
mkdir -p "$(dirname "$output")"
output=$(cd "$(dirname "$output")" && pwd)/$(basename "$output")
tools="$sdk/build-tools/35.0.0"
android="$sdk/platforms/android-35/android.jar"

# Linux/macOS 的 build-tools 带可执行的 d8/apksigner 脚本；Windows 的 build-tools
# 只有 .bat（Git Bash 起不来 .bat）。两者底层都是 java 程序，没有 unix 脚本时直接调 JAR。
winpath() { if command -v cygpath >/dev/null 2>&1; then cygpath -w "$1"; else printf '%s' "$1"; fi; }
d8() { if [[ -x "$tools/d8" ]]; then "$tools/d8" "$@"; else java -cp "$(winpath "$tools/lib/d8.jar")" com.android.tools.r8.D8 "$@"; fi; }
apksigner() { if [[ -x "$tools/apksigner" ]]; then "$tools/apksigner" "$@"; else java -jar "$(winpath "$tools/lib/apksigner.jar")" "$@"; fi; }
main="$project/android/app/src/main"
build="$project/android/app/build"
cache=${HUB_BUILD_CACHE:-"$project/.tools"}
mkdir -p "$cache"
zxing="$cache/zxing-core-3.5.3.jar"
if [[ ! -f "$zxing" ]]; then
  temporary=$(mktemp "$cache/zxing.XXXXXX")
  trap 'rm -f "$temporary"' EXIT
  curl -fLsS --retry 3 'https://repo.maven.apache.org/maven2/com/google/zxing/core/3.5.3/core-3.5.3.jar' -o "$temporary"
  mv "$temporary" "$zxing"
fi
if [[ "$(openssl dgst -sha256 "$zxing" | awk '{print $NF}')" != 8d8064c1636fdaef7189dd9055c7d59950a8940a12f2293956446ec3c109fd82 ]]; then
  echo 'ZXing archive checksum mismatch.' >&2
  exit 1
fi
"$project/scripts/prepare.sh" "$build"

work=$(mktemp -d "$build/sdk.XXXXXX")
trap 'rm -rf "$work"' EXIT
mkdir -p "$work"/{classes,dex,java/net/langamehub,lib}
sed 's/<manifest xmlns:/<manifest package="net.langamehub" xmlns:/' "$main/AndroidManifest.xml" > "$work/AndroidManifest.xml"
"$tools/aapt2" compile --dir "$main/res" -o "$work/resources.zip"
"$tools/aapt2" link -I "$android" --manifest "$work/AndroidManifest.xml" \
  --debug-mode --min-sdk-version 26 --target-sdk-version 35 --version-code 5 --version-name 0.3.2 \
  -A "$build/generated/hub-assets" --java "$work/java" -o "$work/unsigned.apk" "$work/resources.zip"
cat > "$work/java/net/langamehub/BuildConfig.java" <<'JAVA'
package net.langamehub;
public final class BuildConfig { public static final int VERSION_CODE = 5; }
JAVA
find "$main/java" "$work/java" -name '*.java' -type f -print > "$work/sources"
if [[ -n "${HUB_ECJ_JAR:-}" ]]; then
  java -jar "$HUB_ECJ_JAR" -8 -nowarn -encoding UTF-8 -bootclasspath "$android:$tools/core-lambda-stubs.jar" \
    -classpath "$zxing" -d "$work/classes" "@$work/sources"
elif command -v cygpath >/dev/null 2>&1; then
  # Windows 原生 javac：类路径分隔符是 ';'，@argfile 里的 POSIX 路径要先转成 Windows 形式
  classpath="$(cygpath -w "$android");$(cygpath -w "$zxing")"
  while IFS= read -r file; do cygpath -w "$file"; done < "$work/sources" > "$work/sources.win"
  javac --release 8 -encoding UTF-8 -classpath "$classpath" -d "$work/classes" "@$(cygpath -w "$work/sources.win")"
else
  javac --release 8 -encoding UTF-8 -classpath "$android:$zxing" -d "$work/classes" "@$work/sources"
fi
find "$work/classes" -name '*.class' -type f -print > "$work/classes.list"
# 打包统一用 JDK 自带的 jar（Git Bash 通常没有 zip）：jar u 会保留已有条目的压缩方式，
# aapt2 生成的 resources.arsc 仍是 STORED，符合 Android 11+ 的要求。
(cd "$work/classes" && jar cfM ../classes.jar .)
# 一次 d8 调用打包全部类：如果用 xargs 分批调，每批都会往同一目录写 classes.dex，
# 后批覆盖前批会静默丢类、装上之后运行时才炸 NoClassDefFoundError
d8 --debug --min-api 26 --lib "$android" --output "$work/dex" "$work/classes.jar" "$zxing"
cp -R "$build/generated/hub-jni/." "$work/lib/"
cp "$work/dex/"*.dex "$work/"
(cd "$work" && jar ufM unsigned.apk lib ./*.dex)
"$tools/zipalign" -P 16 -f 4 "$work/unsigned.apk" "$work/aligned.apk"
# 固定签名：默认用仓库里的 android/keystore/langamehub.jks，保证每次编译签名一致，
# 新版本可以直接覆盖安装旧版本，不用卸载。详见 android/keystore/README.md。
# 注意：旧工作流的 HUB_DEBUG_KEYSTORE 变量不再生效（它会静默换掉仓库密钥，
# 导致覆盖安装失败且无任何提示）。
key=${HUB_KEYSTORE:-"$project/android/keystore/langamehub.jks"}
key_alias=${HUB_KEY_ALIAS:-androiddebugkey}
key_storepass=${HUB_KEYSTORE_PASSWORD:-android}
key_pass=${HUB_KEY_PASSWORD:-android}
if [[ ! -f "$key" ]]; then
  echo "缺少签名密钥：$key" >&2
  echo "仓库里应当带有 android/keystore/langamehub.jks；若要自己生成，请参考 android/keystore/README.md" >&2
  exit 1
fi
apksigner sign --ks "$key" --ks-key-alias "$key_alias" \
  --ks-pass "pass:$key_storepass" --key-pass "pass:$key_pass" \
  --v4-signing-enabled false --out "$work/signed.apk" "$work/aligned.apk"
apksigner verify "$work/signed.apk" >/dev/null
apksigner verify --print-certs "$work/signed.apk" \
  | grep -m1 'SHA-256 digest' | sed 's/^/    签名 /'
mv -f "$work/signed.apk" "$output"
printf '%s\n' "$output"
