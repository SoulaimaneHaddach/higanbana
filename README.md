# higanbana

A red spider lily (彼岸花, *Lycoris radiata*) that builds itself in the browser from about 120,000 points. A wall of terminal text breaks up, flies into place and becomes the flower. Built with three.js; the flower is generated in code, there are no model files.

```bash
npm install
npm run dev
```

Type a command at the prompt, or use the buttons:

- `open`, `close`: open the flower or fold it back into buds
- `scatter`: blow the points apart
- `build`: build it again from nothing
- `clear`, `help`

Click or press space to skip the build, then to open and close the flower. Drag to look around, and scroll in until the points turn into characters.

- `src/umbel.js` shapes the flower
- `src/points.js` places the points and animates them on the GPU
- `src/terminal.js` is the log and prompt
- `src/main.js` runs the build, camera and controls
