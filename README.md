# higanbana

A red spider lily (higanbana, *Lycoris radiata*) made of Japanese words written in English letters. Words float in the dark, rush in like streaks of light and form a sleeping bud. The stem grows below it, the petals open one by one, and a dark mirror shows a soft reflection. Built with three.js; the flower is generated in code, there are no model files.

```bash
npm install
npm run dev
```

- Drag to turn, scroll to zoom toward the pointer and read the words
- Arrow keys or right-drag to move right, left, up and down
- Click or press space to speed up the build, then to close and open the flower
- Press R to build it again
- On a phone: one finger turns, two fingers zoom and move

Files:

- `src/umbel.js` shapes the flower
- `src/words.js` holds the word list
- `src/flower.js` lays the words along the flower and flies them in
- `src/mirror.js` draws the reflection
- `src/main.js` runs the build, camera and controls
