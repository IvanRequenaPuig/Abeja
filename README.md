# La vida de la abeja · Animación 3D

HTML + CSS + JS + Bootstrap 5 (todo incluido en local, sin CDN).

## Cómo verlo
El modelo 3D no carga abriendo index.html con doble clic (file://). Usa un servidor local:
- VS Code: extensión "Live Server" > Open with Live Server
- o en la carpeta: `python3 -m http.server 8000` y abre http://localhost:8000

## Estructura
- index.html: contenido (secciones, textos en español, contacto)
- css/style.css: diseño y responsive
- js/main.js: escena 3D y movimiento de la abeja con el scroll
- data-bee="x,y,giroY,cabeceoX,alabeoZ,escala" en cada sección: pose de la abeja en esa sección
- assets/: modelo (Bee.glb), máscara, imágenes y fuentes
