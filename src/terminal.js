const LINES = 200;

/** The text side: a scrolling log and a prompt that runs commands. */
export class Terminal {
  constructor({ log, form, input, commands }) {
    this.log = log;
    this.input = input;
    this.commands = commands;
    this.past = [];
    this.cursor = 0;

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      this.run(input.value);
      input.value = '';
    });
    input.addEventListener('keydown', (e) => {
      const step = { ArrowUp: -1, ArrowDown: 1 }[e.key];
      if (!step) return;
      e.preventDefault();
      this.cursor = Math.min(this.past.length, Math.max(0, this.cursor + step));
      input.value = this.past[this.cursor] ?? '';
    });
  }

  run(text) {
    const name = text.trim().toLowerCase();
    if (!name) return;
    if (this.past.at(-1) !== name) this.past.push(name);
    this.cursor = this.past.length;
    this.print(`$ ${name}`, 'said');
    const command = Object.hasOwn(this.commands, name) && this.commands[name];
    if (command) command.run();
    else this.print(`${name}: command not found, try help`);
  }

  print(text, kind = '') {
    const line = document.createElement('div');
    line.textContent = text;
    line.className = kind;
    this.log.append(line);
    while (this.log.childElementCount > LINES) this.log.firstChild.remove();
    this.log.scrollTop = this.log.scrollHeight;
  }

  clear() {
    this.log.replaceChildren();
  }
}
