export const SEO = {
	title: "Urbek Layout Optimizer",
	description:
		"Plan and optimize Urbek city layouts with a browser-based grid editor and deterministic optimization runs.",
	siteName: "Urbek Layout Optimizer",
	siteUrl: "https://urbek.arsaba.dev/",
	themeColor: "#0f172a",
	backgroundColor: "#020617",
	keywords: [
		"Urbek",
		"Urbek optimizer",
		"Urbek planner",
		"layout optimizer",
		"city builder planner",
	].join(", "),
} as const;

function upsertMeta(
	selector: string,
	attributes: Record<string, string>,
	content: string,
) {
	let element = document.head.querySelector(selector);
	if (!(element instanceof HTMLMetaElement)) {
		element = document.createElement("meta");
		for (const [key, value] of Object.entries(attributes)) {
			element.setAttribute(key, value);
		}
		document.head.append(element);
	}
	element.setAttribute("content", content);
}

function upsertLink(
	selector: string,
	attributes: Record<string, string>,
	href: string,
) {
	let element = document.head.querySelector(selector);
	if (!(element instanceof HTMLLinkElement)) {
		element = document.createElement("link");
		for (const [key, value] of Object.entries(attributes)) {
			element.setAttribute(key, value);
		}
		document.head.append(element);
	}
	element.setAttribute("href", href);
}

function upsertJsonLd(id: string, payload: Record<string, unknown>) {
	let element = document.head.querySelector(
		`#${id}`,
	) as HTMLScriptElement | null;
	if (!(element instanceof HTMLScriptElement)) {
		element = document.createElement("script");
		element.id = id;
		element.type = "application/ld+json";
		document.head.append(element);
	}
	element.textContent = JSON.stringify(payload);
}

export function applySeo() {
	const url = new URL(window.location.pathname, SEO.siteUrl).toString();

	document.title = SEO.title;
	upsertMeta(
		'meta[name="description"]',
		{ name: "description" },
		SEO.description,
	);
	upsertMeta('meta[name="keywords"]', { name: "keywords" }, SEO.keywords);
	upsertMeta(
		'meta[name="theme-color"]',
		{ name: "theme-color" },
		SEO.themeColor,
	);
	upsertMeta('meta[property="og:type"]', { property: "og:type" }, "website");
	upsertMeta('meta[property="og:title"]', { property: "og:title" }, SEO.title);
	upsertMeta(
		'meta[property="og:description"]',
		{ property: "og:description" },
		SEO.description,
	);
	upsertMeta(
		'meta[property="og:site_name"]',
		{ property: "og:site_name" },
		SEO.siteName,
	);
	upsertMeta('meta[property="og:url"]', { property: "og:url" }, url);
	upsertMeta('meta[name="twitter:card"]', { name: "twitter:card" }, "summary");
	upsertMeta(
		'meta[name="twitter:title"]',
		{ name: "twitter:title" },
		SEO.title,
	);
	upsertMeta(
		'meta[name="twitter:description"]',
		{ name: "twitter:description" },
		SEO.description,
	);
	upsertLink('link[rel="canonical"]', { rel: "canonical" }, url);
	upsertJsonLd("seo-webapp", {
		"@context": "https://schema.org",
		"@type": "WebApplication",
		name: SEO.title,
		description: SEO.description,
		applicationCategory: "GameApplication",
		operatingSystem: "Any",
		url,
	});
}
