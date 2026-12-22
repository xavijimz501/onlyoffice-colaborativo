# Fuentes personalizadas de ONLYOFFICE

Coloca en esta carpeta los archivos `.ttf` o `.otf` que quieras utilizar en
Document Server, por ejemplo:

- `NotoSans-Regular.ttf`
- `NotoSans-Bold.ttf`
- `NotoSans-Italic.ttf`
- `NotoSans-BoldItalic.ttf`
- `Patria-Regular.ttf`
- `Patria-Bold.ttf`

Los archivos deben obtenerse desde sus fuentes oficiales y respetar sus
licencias. Después de copiarlos, recrea el servicio:

```bash
docker compose up -d --force-recreate documentserver
```

Para comprobar que fueron detectados:

```bash
docker exec onlyoffice-document-server fc-list | grep -Ei "Noto Sans|Patria"
```
