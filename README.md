# higanbana

A red spider lily (彼岸花, *Lycoris radiata*) that builds itself in the browser from about 260,000 dots. They drift in from every direction, settle into a sleeping, closed flower, and then it wakes up and blooms. Built with three.js; the flower is generated in code, there are no model files.

```bash
npm install
npm run dev
```

- Click or press space to skip the build, then to close and open the flower
- Press R to build it again
- Drag to look around, and scroll to zoom

`src/umbel.js` shapes the flower, `src/points.js` places the points and animates them on the GPU, and `src/main.js` runs the build and camera.
