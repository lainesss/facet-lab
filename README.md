# Facet Lab

[![MIT license](https://img.shields.io/badge/license-MIT-green)](LICENSE)

A local chart viewer for folders of CSV and Parquet files. Everything runs in the
browser: files are read where they lie, nothing is uploaded, and source files are
never changed. Missing values stay as gaps.

Try it at <https://lainesss.github.io/facet-lab/>.

## Requirements

- Node.js 24.15 through 24.x. On Windows `scripts/start.bat` installs it into `frontend/.cache/`
  when it is missing.
- A desktop Chromium browser (Chrome, Edge, Vivaldi) to reopen folders and write
  settings into them. Firefox and Safari can view a folder, but it has to be
  chosen again after a reload, and the settings file is downloaded for you to put
  into the folder.

## Run

On Windows, run this from the project root:

```bash
  .\scripts\start.bat
```

On Linux and macOS, install the dependencies from the project root:

```bash
  npm ci --prefix frontend
```

Then start the viewer:

```bash
  npm run dev --prefix frontend
```

The viewer opens at <http://127.0.0.1:43173>. Press Ctrl+C in the terminal to
stop it.

## Use

Drop a data folder on the page, or press **Add** in the dataset list; the gear
next to a dataset opens its settings, which also open right after a folder is added; a new folder joins the list only when they are saved. A long file opens on its last 30 days; stretch the slider under the chart, or
press **Reset zoom**, to see the rest. Draw on a chart with **Draw**, **Line**, **Box**, or **Oval**, then click a shape
to comment on it. Shapes are saved in `facet-lab.notes.json` inside the data
folder: send that file, and whoever puts it into their copy of the folder sees
the same shapes on the same charts. Each file is one
entity, including files in nested folders. Add subplots and charts, configure line
or scatter styles and left or right axes, and pan or zoom.

The dataset name, file type, time column, and chart presets with their per-file layouts are
saved in `facet-lab.json` inside the data folder. Hand the folder to someone else:
once they name it and choose the time column, they get the same charts.

The time column holds dates written year first, such as `2025-03-05` or
`2025-03-05 10:20:30`, with or without a time zone. Rows without a time are not
shown. A CSV column without a name is called by its place, such as `column 1`.

## Deploy

The application is a set of static files. There are two ways to serve them:

- **GitHub Pages.** A push to `main` publishes the site with the `Pages`
  workflow. In the repository settings, set the Pages source to GitHub Actions.
- **Docker.** Run an nginx container, described below.

Build and start the container from the project root, then open
<http://127.0.0.1:8080>:

```bash
  docker compose -f deploy/compose.yaml --env-file deploy/environments/local/.env.local --profile local up -d --build --wait
```

Stop and remove it:

```bash
  docker compose -f deploy/compose.yaml --env-file deploy/environments/local/.env.local --profile local down
```

See the [deployment guide](deploy/README.md) for the other Docker scenarios.

## Development

Run these from the project root. The browser test needs the Playwright
Chromium, installed once:

```bash
  npm exec --prefix frontend -- playwright install chromium
```

Run all checks:

```bash
  npm run check --prefix frontend
```

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE). A built site lists the licenses of the code and the font it
bundles in `third-party-licenses.txt` and `third-party-notices.txt`.
