# higanbana

A red spider lily (higanbana, *Lycoris radiata*) made of Japanese words written in English letters. Words float in the dark, rush in like streaks of light and form a sleeping bud. The stem and red roots grow below it, then the flower wakes: petals open and new words keep flying in to build the inner petals, the long stamens and their golden tips, one after another. Light snow falls around it. The floor is a dark pool that shows a soft reflection, and one word at a time drops from the flower into it like water and makes rings. Built with three.js; the flower is generated in code, there are no model files.

```bash
npm install
npm run dev
```

- Drag to turn, scroll to zoom toward the pointer and read the words
- Arrow keys or right-drag to move right, left, up and down
- Click a spot on the flower to zoom in to it, click again to go closer, and once more to come back
- Press space, or click beside the flower, to close and open it; during the build this speeds it up
- Press R to build it again
- On a phone: one finger turns, two fingers zoom and move

Files:

- `src/umbel.js` shapes the flower
- `src/words.js` holds the word list
- `src/flower.js` lays the words along the flower and flies them in
- `src/mirror.js` draws the pool: the reflection and the rings
- `src/drops.js` makes the words that fall into the pool
- `src/snow.js` makes the snow
- `src/main.js` runs the build, camera and controls
