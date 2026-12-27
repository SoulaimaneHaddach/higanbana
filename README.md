# higanbana

A red spider lily (higanbana, *Lycoris radiata*) made only of Japanese words written in English letters. Words rush in like streaks of light and form a sleeping bud, then the stem grows out of the dark pool and the flower wakes. Petals open and new words keep flying in to build the inner petals, the long stamens and their golden tips. Each petal carries one line of a short poem when you zoom in. A heartbeat of light travels up through the words, and now and then a petal breaks into words, drifts onto the water and grows back. One word at a time drops from the flower into the pool and makes rings. Light snow falls around it, and the night slowly turns from black to deep blue to a faint red dawn as the flower opens. Every few minutes the flower dissolves into rising words and builds the next one.

Type words and press Enter to build the flower from your own words. Press Escape to clear what you typed, or to go back to the original flower.

Built with three.js. The flower is generated in code; there are no model files and no sound files (the sound is synthesized in the browser).

```bash
npm install
npm run dev
```

## Controls

- Click a spot on the flower to zoom in, click again to get closer, and click once more to go back out.
- Click beside the flower to open or close it. Space does the same.
- Drag to turn the view, scroll to zoom, and use the arrow keys to move.
- Type letters and press Enter to build the flower from your words. Backspace edits, Space adds a gap between words, Escape clears the text or goes back to the original flower.
- The backquote key (`) turns the sound on or off. The sound starts with your first key press or click, because browsers need that first step.

## Files

- `src/umbel.js` builds the flower's shape: the stem, bracts, stalks, petals, stamens and anthers.
- `src/flower.js` places every word on that shape and holds the shader that animates them.
- `src/words.js` builds the word atlas, including the poem lines.
- `src/drops.js` makes the falling word and its rings on the pool.
- `src/mirror.js` draws the pool and its reflection.
- `src/snow.js` draws the snow.
- `src/sound.js` makes the wind, the soft notes and the drops, with the Web Audio API.
- `src/main.js` runs the camera, the build, the typing and the loop.
