import { mountViewer } from "./app/mount-viewer";
import "./styles/global.css";

const root = document.querySelector<HTMLDivElement>("#root");
if (root === null) throw new Error("Root element not found");
mountViewer(root);
