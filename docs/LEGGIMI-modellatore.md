# ASSET PER SVILUPPO - CRYPTA 1565

Asset 3D separati per fare le interazioni (QR, fotocamera, soffio nel microfono). Tutto in **scala di grigi**.
Glossario: glTF **Y-up**, unita' = **metri**; ogni livello ha stessa origine/pianta (sovrapponibili senza offset).

## Mappa del progetto
3 livelli = discesa chiaro -> medio -> nero:
1. **Aula magna 1** (superficie, chiara, mesh)
2. **Aula magna 2** (memoria 1565, sottosuolo: mesh + nuvola di punti + oggetti)
3. **Aula magna 3** (l'eco: solo punti bianchi su nero + suore fantasma + Santa Chiara)
Il passaggio tra livelli avviene con una **nebbia** che copre la scena; un **soffio nel microfono** la apre e si "scende". Qui ci sono solo gli asset: nebbia, soffio, QR, fotocamera e testi sono da fare.
Sala: x da -3.5 a +3.5, ingresso/portico z ~ -9, abside z ~ +8, volta ~9.8 m, pavimento y=0.

## Asset
| File | Tipo | Peso | Tri / punti | Dimensioni (x,y,z) m | Origine / pivot |
|---|---|---|---|---|---|
| 01/aula_L1.glb | mesh | 1,9 MB | 16.121 tri | 8,8 x 11,3 x 19,8 | origine della sala |
| 02/aula_L2.glb | mesh (31 nodi) | 5,0 MB | 39.948 tri | 8,8 x 11,4 x 19,8 | origine della sala |
| 02/aula_L2_points.glb | POINTS | 1,9 MB | 78.900 | 8,9 x 11,4 x 19,9 | origine della sala |
| 02/oggetti/ruota.glb | mesh (3 nodi) | 1,2 MB | 720 tri | 3,16 x 3,12 x 1,28 | centrata in x/z, base a y=0; nodo `ruota_drum` a (0,1.65,0) sull'asse verticale |
| 02/oggetti/oggetto1_anfora.glb | mesh | 25 KB | 336 tri | 0,57 x 1,19 x 0,55 | centro-base (y=0 alla base) |
| 02/oggetti/oggetto2_candelabro.glb | mesh | 27 KB | 358 tri | 0,54 x 1,63 x 0,50 | centro-base (y=0), 5 candele con fiamma (materiale `glow_L2`) |
| 02/oggetti/oggetto3_lampada.glb | mesh | 52 KB | 712 tri | 0,30 x 5,50 x 0,27 | **punto di aggancio superiore** (y=0 in alto, pende verso -Y) |
| 03/aula_L3_points.glb | POINTS | 6,6 MB | 274.934 | 7,8 x 11,4 x 18,4 | origine della sala |
| 03/aula_L3_shell.glb | mesh nera | 0,2 MB | 5.964 tri | 8,8 x 12,0 x 18,7 | origine della sala (occlusore, opzionale) |
| 03/aula_L3_info.json | JSON | 6 KB | - | - | posizioni fantasmi, camera path, misure |
| 03/ghosts_unico/aula_L3_ghosts.glb | POINTS (7 nodi) | 2,4 MB | 99.905 | - | ogni nodo ai piedi |
| 03/personaggi/suora.glb (= monaca_01, frontale) | POINTS | 276 KB | 11.730 | 0,88 x 1,74 x 0,83 | ai piedi (y=0) |
| 03/personaggi/suore/suora_02..06.glb | POINTS | ~276-282 KB | 11.733 / 11.743 / 12.000 / 11.997 / 11.703 | h 1,3-1,75 (la 03 e' in ginocchio) | ai piedi |
| 03/personaggi/santa_chiara.glb | POINTS | 681 KB | 28.999 | 1,32 x 2,30 x 1,04 | ai piedi; include aureola, raggi e sfera luminosa |

Le figure singole sono ricavate dai buffer originali di `aula_L3_ghosts.glb` (stesse posizioni locali, nome nodo originale `monaca_0N`/`santa_chiara`, conteggio punti verificato identico).

### Oggetti della sala L2 (scelta)
- Oggetto 1 = **anfora**: la prima brocca grande a 7 parti (corpo, collo, anse). Nella scena ce ne sono 3 uguali + una piccola.
- Oggetto 2 = **candelabro** a treppiede con 5 candele (in scena ce ne sono 3).
- Oggetto 3 = **lampada** appesa: catena + lampada con fiamma (in scena 3). Pivot al punto di aggancio alla volta: ruotando il nodo oscilla come un pendolo.
- Sono estratti per parti staccate dalle mesh uniche `anfore`, `candelabri`, `lampade` (facce raggruppate per vicinanza), senza toccare la scena.

## Animazioni suggerite
- **Ruota**: `ruota_drum.rotation.y += dt*0.6` (gira attorno a Y, il telaio `ruota_frame` resta fermo).
- **Suore**: fluttuare/ondeggiare piano (`position.y = 0.08*sin(t*1.5)+0.08`), dissolvere con opacita'.
- **Santa Chiara**: alone che pulsa (opacita'/dimensione punto), leggera fluttuazione.
- **Lampada**: oscillazione di pochi gradi su rotation.z dal pivot; **candele**: flicker dell'intensita' di una PointLight.
- Posizionamento fantasmi nella sala: `aula_L3_info.json` -> `ghost_placement` (position + rotationY_deg).

## Come usarli
- Mesh: `GLTFLoader`. Punti: `o.material = new THREE.PointsMaterial({size:0.02, sizeAttenuation:true, vertexColors:true, transparent:true, depthWrite:false, blending:THREE.AdditiveBlending}); o.frustumCulled=false`.
- **COLOR_0 dei punti e' in lineare** (R=G=B); con shader tuoi converti `pow(c,1/2.2)` in uscita.
- **Lightshafts** (`lightshafts` in aula_L2.glb): materiale `shaft_L2`, BLEND/additivo, `depthWrite=false`.
- **Edera** (`ivy_L2`): `alphaMode: MASK` (cutout, no blending).
- Estensioni usate: `KHR_materials_emissive_strength`, `KHR_materials_specular` (GLTFLoader di three le legge). Texture incorporate nei GLB.
- Shell L3: `colorWrite=false, depthWrite=true`, serve come occlusore.

## Performance mobile
Un livello alla volta (L3 ~375k punti): `dispose()` di geometrie/texture del precedente e precarica il successivo sotto la nebbia. `setPixelRatio(min(dpr,2))`, antialias e ombre off in L3, `setDrawRange` per ridurre i punti, eventuale Draco/meshopt (`gltf-transform optimize`). Gli asset singoli sono leggeri (le figure ~12-29k punti).

## Esempio e altro
- `04_Esempio_minimo/`: `Avvia.command` (doppio clic, server locale su porta libera) apre `index.html` (3 livelli) ; `oggetti.html` e' il **viewer degli asset singoli** (selettore: ruota, anfora, candelabro, lampada, suora, Santa Chiara, suore 02-06; OrbitControls, luce neutra, punti come THREE.Points, assi e griglia all'origine). three 0.180 incluso, funziona offline. Serve un server (no file://).
- `05_Blender/aula_levels.blend`: sorgente grigio (~36 MB). `06_Anteprime/`: PNG dei livelli e dei singoli asset.
- Documentazione completa del pacchetto dei livelli: `PACCHETTO_ASSET_3D/LEGGIMI.md` (stessi livelli, spiegazione di soffio/fotocamera/QR e transizioni).
