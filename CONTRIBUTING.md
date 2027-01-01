# Contributing

## Setup

Install [Git](https://git-scm.com/), [Node.js](https://nodejs.org/) 24.15 through
24.x, and [pre-commit](https://pre-commit.com/). Run these from the project root:

```bash
  npm ci --prefix frontend
  npm exec --prefix frontend -- playwright install chromium
  pre-commit install
```

Work on a feature branch.

## Checks

```bash
  npm run check --prefix frontend
```

The Docker scenarios in the [deployment guide](deploy/README.md) run the same
checks the way CI does.

## Issues and pull requests

Anyone can open an issue. For a bug, give the steps, the expected and the actual
behavior, and the browser with its version. Attach a small made-up data file,
never a private one.

Pull requests are accepted from collaborators only. Keep one focused, say what
changed and how you checked it, and update tests and documentation when behavior
changes.
