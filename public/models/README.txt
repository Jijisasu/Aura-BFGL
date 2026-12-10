MODELLO 3D DELL'AULA MAGNA
==========================

Metti qui il file:

    public/models/aula.glb

Se il file esiste, l'app lo carica al posto dell'aula segnaposto; se non esiste
(o non e' un .glb valido) usa l'aula segnaposto. Non serve cambiare codice.

Consigli per l'export (Blender, ecc.):
- formato glTF binario (.glb), senza compressione Draco/Meshopt (non supportata);
- unita' in metri, asse Y verso l'alto;
- texture incluse nel file, possibilmente piccole (max 2048 px) per girare bene su un proiettore;
- luci opzionali: il codice aggiunge luce ambiente e direzionale se il modello non ne ha.

Dopo averlo aggiunto regola il percorso della camera in src/aula/config.js
(sezione camera.model: start, end, lookStart, lookEnd) e, se serve,
modelTransform (scala, posizione, rotazione). Poi: npm run build.
