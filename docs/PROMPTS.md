# Prompts das imagens

As camadas da cena foram geradas no ChatGPT, todas na **mesma conversa** para manter o estilo. Cada imagem em PNG; da 2 em diante, com fundo transparente.

## 1. Estilo + céu → `img/ceu.jpg`

```
I'm making image layers for an animated scene of Manhattan on a weekday morning, about 7 a.m. Every image in this chat must look like a real, unedited photograph: shot on 35mm film, Kodak Portra 400, natural light only, soft film grain, slightly imperfect framing, realistic muted colors, low contrast. Avoid anything that looks like a digital painting, CGI or AI art: no glowing halos, no rim lights, no god rays, no fog glow, no fantasy or gothic architecture, no perfect symmetry, no text or logos.

First image: ONLY the sky over Manhattan at sunrise, no buildings. Wide 3:2. Pale clear sky: soft blue at the top warming into peach and light gold near the bottom, a few thin real-looking clouds catching the first sun. Leave the bottom third plain, buildings will cover it.
```

## 2. Skyline ao fundo → `img/skyline-fundo.png`

```
Same photographic style. Distant Midtown Manhattan skyline at sunrise, seen from a few blocks away, wide 3:2, TRANSPARENT background (no sky). A realistic mix of glass office towers and older limestone and brick buildings, flat roofs with wooden water tanks and HVAC units. Warm golden sunlight hits only the tops of the buildings; the lower parts are in cool blue morning shade. Many office windows with lights on inside. Buildings fill only the bottom half of the image.
```

## 3. Prédios das laterais → `img/perto-esq.png` e `img/perto-dir.png`

```
Same photographic style. Close New York buildings on the LEFT and RIGHT edges only, the CENTER 40% fully TRANSPARENT. Wide 3:2, TRANSPARENT background. Brick and cast-iron loft buildings like in the Flatiron District: fire escapes, cornices, large windows, a few with office lights on, an awning on the ground floor. Morning sun on the upper floors, street level in shade.
```

A imagem foi cortada em duas: o lado esquerdo e o lado direito.

## 4. A torre → `img/torre.png`

```
Same photographic style. A straight-on, perspective-corrected architectural photograph (shift lens) of ONE pre-war New York commercial loft building, like the ones in NoMad or the Flatiron District, centered, portrait 2:3, TRANSPARENT background. Red-brown brick and cream terracotta facade, a simple cornice at the top (no spire, no pointed crown), early morning sun warming the upper part of the facade.
Between the cornice and the ground floor there are EXACTLY 6 identical floors, each with EXACTLY 3 large windows side by side, all the same size and perfectly aligned in a grid. Each of these 18 windows is filled with flat, solid pure black (#000000), with no reflections or details, so I can replace them later.
The ground floor is a small, cozy coffee shop with a big warm-lit window and a dark green awning without text.
```

## 5. Rua → `img/calcada.png`, `img/poste.png`, `img/hidrante.png`, `img/carrinho.png`, `img/bueiro.png`

```
Same photographic style. A wide 3:1 New York street-level strip at 7 a.m., TRANSPARENT above the street scene: concrete sidewalk with a granite curb, slightly wet asphalt, a steaming street vent, a fire hydrant, a simple modern street light, and a small stainless-steel coffee cart with a little steam coming from it. No people, no cars, no text.
```

Cada objeto foi recortado em separado para ficar na escala da torre.

## 6. Táxi → `img/taxi.png`

```
Same photographic style. A modern yellow New York taxi (generic sedan, no brand, no readable text) seen exactly from the side, facing right, TRANSPARENT background, morning light reflecting on the paint.
```

## 7. Pedestres → `img/pessoa1.png`, `img/pessoa2.png`, `img/pessoa3.png`

```
Same photographic style. Three separate New York commuters walking to the right, side view, full body, TRANSPARENT background, spaced apart on one row: a woman in a trench coat holding a paper coffee cup, a man in a suit with a backpack, a young person with headphones. Slight natural motion, realistic.
```

## Dica

Se uma imagem vier com cara de IA, peça na mesma conversa: *"make it look like an unedited phone photo, less contrast, less perfect"*.
