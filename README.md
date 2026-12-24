# MECH CORE

Браузерный 3D-экшен про мехов в духе Armored Core 1: PS1-стилистика (рендер 480×270 с дизерингом), процедурные модели, 10 миссий на 10 разных аренах (от 52 до 140 м), 9 типов противников, финальный босс COLOSSUS на своей арене, погода и разрушаемые укрытия, хангар с кастомизацией и магазином.

**Играть онлайн:** https://alhorn.github.io/deep-mecha/

---

## Возможности

- **Мех с весом**: инерция, сцепление ног с грунтом, буст, рывок уворота на короткое нажатие Shift, автодоворот к захваченной цели.
- **10 миссий** с разными целями: зачистка, выживание волнами, подрыв генераторов на время, убийство ACE-босса, его усиленной версии WARLORD и финального босса **COLOSSUS**. Рейтинг S/A/B/C по времени и остатку AP, кредиты за прохождение. Поздние миссии идут на самых больших аренах — 124, 132 и 140 метров.
- **Погода на аренах**: снег на Glacier Base, дождь на Reactor Row, The Grid и в порту, пыльная дымка в крепости и каньоне, искры/пепел на Zenith Spire и в Obsidian Crucible.
- **Разрушаемые укрытия**: ящики, контейнеры и баррикады (помечены янтарным на миникарте) разбиваются выстрелами, ракетами, взрывами и ударом COLOSSUS; взрыв осколков бьёт по врагам рядом, оставляет щебень и подпалины на земле, возможна цепная детонация.
- **Финал — COLOSSUS**: четырёхногий осадный шагоход (9000 AP) на арене «Obsidian Crucible»: три фазы (пушки → веерные залпы + кольца болтов + дроны → 5-пушечные очереди, 16-болтовые кольца, 6-ракетные залпы + катера), удар-молот по земле вблизи и вызов подкреплений при смене фазы.
- **6 арен** 52–108 м: учебный плац, старый двор, крепость с воротами и башнями, реакторный ряд с трубами и залом-туннелем, каньон из скал и арок, порт с ангарами, контейнерами и кранами.
- **8 типов врагов**: стрелок RIFLEMAN, катер STRIKER, тяжёлый HEAVY, дрон WASP, снайпер MARKSMAN (зарядка + рельса), турель, генератор, босс ACE с тремя фазами (залпы ракет, веер болтов).
- **ИИ**: патрули, тревога по виду/выстрелу/урону, оповещение союзников, подавление огнём (рывок в сторону под прицелом), тактика «ударил — отскочил» у катеров, смена позиции снайпером.
- **Хангар и магазин**: 4 фрейма, 4 оружия правой руки, 3 клинка, 3 ракетных модуля, 4 окраски; премиум-детали и краски покупаются за кредиты (VANGUARD, RAILGUN, PHASE EDGE, SIEGE).
- **Тактическая миникарта** (полупрозрачная, справа внизу): стены, укрытия, блипы врагов, цель захвата, стрелка игрока и линия прицела.
- **Камера с поджатием**: не проходит сквозь стены, здания, колонны, навесы и трубы.

## Управление

| Действие | Клавиатура / мышь | Геймпад |
|---|---|---|
| Движение | WASD | левый стик |
| Прицел | мышь (клик по экрану — захват курсора), стрелки — резерв | правый стик |
| Буст / рывок уворота | Shift: удержание — буст, короткое нажатие — рывок | RB / RT |
| Прыжок | Space | A |
| Захват цели | Tab / Q | LB |
| Оружие правой руки | ЛКМ / J | X |
| Ракеты | ПКМ / K | Y |
| Клинок | F / L | B |
| Выйти в хангар | Esc / Backspace | — |

## Миссии

| Код | Название | Карта | Цель | Врагов |
|---|---|---|---|---|
| OP-01 | TRAINING GROUND | Proving Ground, 52 м | уничтожить всех (2 волны) | 5 |
| OP-02 | INTERCEPT | Kestrel Yard, 64 м | уничтожить всех (2 волны) | 7 |
| OP-03 | HOLD THE LINE | Iron Fortress, 92 м | продержаться 75 с, 5 волн | 17 |
| OP-04 | BLACKOUT | Reactor Row, 88 м | уничтожить 4 генератора за 110 с | 14 |
| OP-05 | ACE ELIMINATION | Echo Canyon, 84 м | уничтожить ACE (3 фазы) | 7 |
| OP-06 | BROKEN SKY | Broken Sky Port, 108 м | уничтожить всех, 5 волн | 19 |
| OP-07 | FROZEN FRONT | Glacier Base, 124 м | уничтожить всех, 3 волны | 15 |
| OP-08 | GRID BREAKER | The Grid, 132 м | уничтожить 5 генераторов за 130 с | 18 |
| OP-09 | IRON ZENITH | Zenith Spire, 140 м | уничтожить WARLORD (4200 AP) | 17 |
| OP-10 | THE CRUCIBLE | Obsidian Crucible, 136 м | уничтожить COLOSSUS (9000 AP, 3 фазы) | 1 + 4 подкрепления + призывы |

Миссии открываются по очереди; за победу платят кредиты (S — ×1.5, A — ×1.25, B — ×1, C — ×0.75 от базовой награды). Прогресс, покупки и сборка хранятся в `localStorage` браузера.

## Технологии и структура

TypeScript, Vite, Three.js. Никаких внешних ассетов: все модели, текстуры и эффекты процедурные.

```
src/
  sim/        чистая логика без Three.js и DOM (покрыта тестами)
    mech.ts      движение, инерция, буст, рывок
    combat.ts    захват цели, оружие, ракеты, урон
    ai.ts        враги, фазы босса, снаряды
    missions.ts  миссии, цели, рейтинг, прогресс
    arena.ts     данные 6 карт, коллизии
    build.ts     фреймы, оружие, окраски
    shop.ts      магазин
    camera.ts    поджатие камеры
  render/     мех, мир, эффекты, PS1-постобработка
  ui/         HUD, хангар, миникарта, всплывающие цифры
  game/       ввод (клавиатура, мышь, геймпад)
tests/        79 юнит-тестов симуляции (node:test)
```

## Локальный запуск

```bash
npm install
npm run dev          # http://127.0.0.1:5173
npm test             # 79 тестов симуляции
npm run typecheck    # tsc --noEmit
npm run build        # прод-сборка → dist/
npm run preview      # локальный просмотр прод-сборки
```

## Публикация

Сайт на GitHub Pages собирается из папки `docs/` ветки `main` (Settings → Pages → Deploy from a branch: `main` / `/docs`). После изменений:

```bash
npm run build:pages  # проверка типов + сборка в docs/
git add -A && git commit -m "..." && git push
```


## Passive modules & Endless survival

- **Passive modules (chips)**: nine modules are sold in the supply shop (`M-01 ARMOR PLATING` ? `M-09 SALVAGE RIG`). Buy one to unlock it, then equip up to three in the `PASSIVE MODULES` block of the hangar (right panel, ? ? cycles through owned modules and `EMPTY`; no duplicates). They tune frame stats (AP +15%, energy, boost, dodge, servos), weapon loadout (magazines +30%, reload ?15%, blade damage +20% / cooldown ?20%), nano repair (8 AP/s after 5 s out of combat) and salvage (+25% credits).
- **Endless survival (`? ENDLESS SURVIVAL`)**: always-available row at the bottom of the mission list. Every run generates a fresh procedural arena (80?124 m, random theme/weather, buildings, container stacks, walls, towers/rocks, canopies/pipes) and an endless stream of waves that grow in size (3 ? 10 enemies) and armour (+7% AP per wave). `ACE` arrives every 5th wave, `COLOSSUS` every 10th. Clearing a wave banks 300 + 90 ? wave credits, restores 10% AP and refills energy. When the mech falls, banked credits are paid out and the best cleared wave is saved in the hangar.


## Body-part customisation (Head / Core / Arms / Legs)

Like Armored Core, the mech is now tuned per body part: besides the frame, right arm, left arm, shoulder, paint and passive modules, the hangar has a **BODY PARTS** block with four independently cycled slots. Every slot ships with the free stock `STD` part plus three premium variants sold in the supply shop (12 new shop items). Each premium part gives bonuses and a drawback:

- **HEAD**: `HD-00 STANDARD` (free) ? `HD-14 OBSERVER` (3 500 CR: +35% lock range, -10% spread, -3% AP) ? `HD-25 GUNNER` (4 000: -22% spread, -12% reload, -8% energy regen) ? `HD-40 AEGIS` (5 500: +6% AP, +4 AP/s repair out of combat, +10% spread, -10% lock range).
- **CORE**: `CO-00 STANDARD` (free) ? `CO-21 BASTION` (7 000: +14% AP, -5% speed and boost) ? `CO-33 REACTOR` (6 500: +25% energy capacity, +20% energy regen, -6% AP) ? `CO-45 HUNTER` (6 000: +8% boost speed and turn rate, -5% AP).
- **ARMS**: `AR-00 STANDARD` (free) ? `AR-17 MARKSMAN` (4 500: -20% spread, -8% reload, -10% blade damage) ? `AR-29 BRAWLER` (5 500: +30% blade damage, -12% blade cooldown, +12% spread) ? `AR-36 HAULER` (5 000: +25% magazine size, +15% reload, +8% boost drain).
- **LEGS**: `LG-00 STANDARD` (free) ? `LG-14 SPRINTER` (5 000: +12% speed, +10% strafe, -7% AP) ? `LG-27 STRIDER` (5 000: +18% jump, +25% air control, +8% dodge speed, -4% AP) ? `LG-39 ANCHOR` (6 000: +10% AP, +12% turn rate, -15% dodge cooldown, -7% speed).

Each variant also changes the 3D silhouette: head shapes (observer tower with dish, wide gunner visor with twin scopes, armoured aegis helm), core chests (bastion slabs + ivory strip, glowing reactor eye with coils, swept hunter fins), arms (stabiliser rails, brawler pauldrons, hauler ammo crates) and legs (slim sprinter with calf fins, strider jump bells + thigh verniers, anchor outrigger foot pads + reinforced shins). Parts stack multiplicatively with each other, with passive modules and with the frame; the hangar spec sheet and weapon stats reflect the equipped parts, and the supply shop sells them alongside frames, weapons and modules. Stock parts are a no-op, so older saves without part slots keep working.

The backpack thrusters were rebuilt too: engine pods now sit side by side on a booster deck with real air gaps (two bells on light/medium/vanguard, four on heavy) instead of overlapping.
