# Estrellas de la casa

App web instalable en Android para repartir los quehaceres de la familia. Cada quehacer suma estrellas según su dificultad y la edad de quien lo hace; las estrellas se cambian por premios y suman a una meta de todos.

En este repositorio no hay datos de ninguna familia. Los nombres, las edades y las estrellas se cargan desde la app y se guardan en Firebase.

## Puesta en marcha

1. En [Firebase](https://console.firebase.google.com) crear un proyecto con el plan gratuito (Spark).
2. En **Authentication**, activar el acceso **Anónimo**.
3. En **Firestore Database**, crear la base en modo producción y pegar en **Reglas** el contenido de `firestore.rules`.
4. En **Configuración del proyecto**, agregar una app web y copiar `firebaseConfig` en `config.js`.
5. En GitHub, **Settings > Pages**, publicar la rama `main`, carpeta raíz.

Mientras `config.js` tenga `null`, la app anda en modo prueba y guarda todo en ese único dispositivo.

## Seguridad

El código familiar, de 24 caracteres al azar, es la llave: quien lo tiene puede ver y cambiar los datos de esa familia. El PIN de adultos evita que los chicos se aprueben solos desde la app, pero no es una protección contra alguien con conocimientos técnicos.

## Archivos

- `logic.js`: turnos, fechas y estrellas.
- `seed.js`: quehaceres y premios iniciales.
- `store.js`: guardado compartido (Firestore) o local (prueba).
- `app.js`, `app.css`: pantallas.
- `vendor/`: Firebase JS SDK y la tipografía Gabarito.
