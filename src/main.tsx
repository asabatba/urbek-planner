import React from "react";
import ReactDOM from "react-dom/client";
import UrbekOptimizer from "./optimizer/UrbekOptimizer";

const rootElement = document.getElementById("root");

if (!rootElement) {
	throw new Error('Root element "#root" was not found.');
}

ReactDOM.createRoot(rootElement).render(
	<React.StrictMode>
		<UrbekOptimizer />
	</React.StrictMode>,
);
