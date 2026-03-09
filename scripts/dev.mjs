import { spawn } from "node:child_process";

const children = [];

function run(command, args, env = {}) {
	const child = spawn(command, args, {
		stdio: "inherit",
		shell: true,
		env: { ...process.env, ...env },
	});
	children.push(child);
	child.on("exit", (code) => {
		if (code && code !== 0) {
			process.exitCode = code;
			for (const other of children) {
				if (other !== child && !other.killed) {
					other.kill();
				}
			}
		}
	});
}

run("go", ["run", "./cmd/server"], { PORT: "8080" });
run("vite", ["--host", "127.0.0.1", "--port", "5173"]);

function shutdown() {
	for (const child of children) {
		if (!child.killed) {
			child.kill();
		}
	}
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
