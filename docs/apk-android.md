# APK Android (preview para teléfono real)

Estado: **APK universal generada y verificada en emulador** (2026-12-15); pendiente de instalación en teléfono real (el propietario no tenía el teléfono a mano en ese momento). Archivo en `apps/mobile/dist/` (ignorado por Git):

| Archivo | Contenido |
| --- | --- |
| `LogisticaAC-0.1.0-preview-universal.apk` | **Recomendado para teléfonos reales.** 44 MB; `native-code: arm64-v8a, x86_64`; incluye 19 bibliotecas nativas por ABI. Firma debug (APK Signature Scheme v2). |
| `LogisticaAC-0.1.0-preview.apk` | Misma build universal (se sobrescribió para conservar el enlace anterior). |

- Paquete: `com.logisticaac.app` · versión `0.1.0` (versionCode 1).
- `minSdkVersion 24` (Android 7.0+), `targetSdkVersion 36`.
- SHA-256 de la build universal: `E91508EB5EA03776800A3C151C73F8DC57D69CEEE0A28EB3A84D98B316F60318`.
- Firma **debug**: sirve para pruebas internas; no publicar en Play Store. Para distribución oficial usar EAS (`eas build -p android --profile preview`, perfil `apk` en `eas.json`; el perfil `production` genera AAB).

## Por qué falló la APK anterior en el teléfono

La primera APK se compiló con `-PreactNativeArchitectures=x86_64` para el emulador Android 16 del equipo. El resultado solo tenía `lib/x86_64/…` (`native-code: 'x86_64'`), así que un teléfono real (ARM, `arm64-v8a`) la rechaza con “archivo no compatible con este teléfono”. No era un problema de Android ni de firma.

La APK universal incluye `arm64-v8a` y `x86_64`, por lo que instala en teléfonos reales y sigue funcionando en el emulador x86_64.

Verificación rápida del APK antes de instalarlo (Windows, Android SDK):

```powershell
& "$env:LOCALAPPDATA\Android\Sdk\build-tools\36.0.0\aapt.exe" dump badging `
  apps/mobile/dist/LogisticaAC-0.1.0-preview-universal.apk |
  Select-String 'native-code|sdkVersion|package'
```

Debe mostrar `native-code: 'arm64-v8a' 'x86_64'`.

## Verificación de la build universal

- `aapt dump badging`: `native-code: 'arm64-v8a' 'x86_64'`; `sdkVersion: 24`; `targetSdkVersion: 36`; paquete `com.logisticaac.app`.
- 19 bibliotecas `.so` en `lib/arm64-v8a/` y 19 en `lib/x86_64/`.
- `apksigner verify`: firma v2 válida; certificado `CN=Android Debug`.
- Instalada con `adb install -r` en el emulador Android 16 (x86_64): **Success**; el sistema eligió `primaryCpuAbi=x86_64` (las libs arm64 quedan para el teléfono).
- La app abrió, permitió iniciar sesión como domiciliario y cargó el home (10 pendientes, 1 entregado, pedido actual “Cliente La Candelaria”).
- **Pendiente**: instalar el archivo `...-universal.apk` en el teléfono real cuando esté disponible y confirmar que ya no aparece “archivo no compatible”. Si persiste, revisar modelo/versión Android y confirmar que se está usando el archivo de 44 MB.

## Instalación en el teléfono

1. Copia `LogisticaAC-0.1.0-preview-universal.apk` al teléfono (USB, Google Drive, WhatsApp, etc.).
2. En Android, permite instalar apps desconocidas para el explorador/Archivos que uses y abre el APK.
3. Si el teléfono lo pide, acepta el aviso de que es una app de prueba (firma debug).
4. Inicia sesión como domiciliario con la cuenta activa. La app registra el Expo Push Token automáticamente; requiere Google Play Services y permiso de notificaciones para recibir push.
5. Comprueba en **Inicio** que el mapa se ve oscuro con atribución “© OpenStreetMap contributors” (build nueva) y que aparecen los pedidos asignados.

Si vuelve a decir “archivo no compatible”, verifica que estás usando el archivo `...-universal.apk` (44 MB) y no la descarga antigua (26,5 MB, solo x86_64); borra la descarga anterior y vuelve a copiar la nueva.

## Notas de compilación

- La app usa Expo SDK 58 + React Native con Hermes. Para una APK local de release se ejecuta `expo prebuild --platform android --no-install` y luego Gradle `assembleRelease` incluyendo **arm64-v8a**:

  ```powershell
  .\gradlew.bat assembleRelease '-PreactNativeArchitectures=arm64-v8a,x86_64' -x lintVitalRelease
  ```

- En este equipo Windows fue necesario un workaround temporal por el límite de 260 caracteres de CMake/Ninja (módulos nativos en ruta corta con junctions, argumento `CMAKE_OBJECT_PATH_MAX=256` y compilación desde la raíz `C:`); no forma parte del repositorio. La vía recomendada para builds reproducibles es EAS en la nube (`eas build -p android --profile preview`).
- La webhook de push y el resto del flujo no dependen de la APK; el detalle está en [`push-notificaciones.md`](push-notificaciones.md).
