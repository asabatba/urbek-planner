import React from "react";
import ReactDOM from "react-dom/client";
import UrbekOptimizer from "./optimizer/UrbekOptimizer";
import { applySeo } from "./seo";

const rootElement = document.getElementById("root");

if (!rootElement) {
	throw new Error('Root element "#root" was not found.');
}

applySeo();

ReactDOM.createRoot(rootElement).render(
	<React.StrictMode>
		<UrbekOptimizer />
	</React.StrictMode>,
);
