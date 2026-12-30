# Shelf pictures

Rendered 3D books with blank spines. `shelfArt.ts` places them and sets each student's title on top as live text.

- `lr`, `rc` and `sr` are LR Training, RC Training and Speed Reading.
- `b0` to `b4` are the five books. `r0` to `r4` are the same books with the red ribbon for unfinished work.
- `s0` to `s5` are the empty shelf with the shadows that none to five books throw.
- `layout.json` holds where each book and its title go, as percentages of the shelf picture.

To render them again, install Blender's Python module (`pip install bpy pillow numpy`) in a separate environment, then:

    python scripts/reading-shelf/render.py out lr all 0.65 64
    python scripts/reading-shelf/render.py out rc all 0.65 64
    python scripts/reading-shelf/render.py out sr all 0.65 64
    python scripts/reading-shelf/pack.py out src/features/reading-center/dashboard/shelf-art

Book sizes, cloth colours and emblems are the `SET` table at the top of `render.py`.
