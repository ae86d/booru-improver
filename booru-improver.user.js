// ==UserScript==
// @name        Booru Improver
// @description Makes booru style sites much nicer to view.
// @include     https://rule34.xxx/*
// @include     https://e621.net/posts/*
// @include     https://gelbooru.com/*s=view*
// @include     https://realbooru.com/*
// @include     https://booru.allthefallen.moe/posts*
// ==/UserScript==

(() => {
    // biome-ignore lint/suspicious/noRedundantUseStrict: userscripts aren't strict by default
    "use strict";

	////////////////
	/// Settings ///
	////////////////

	// Whether to enable zooming in by clicking on the image, which can then be
    // scrolled in.
	const ZOOM_HOOK_ENABLED = true;

	// How many pixels to scroll at a time when the image is zoomed in.
	const ZOOM_HOOK_PIXELS_TO_SCROLL = 120;

	// How long the zoomed scroll transition/animation should take.
	const ZOOM_HOOK_TRANSITION_MS = 200;

	// Whether to reset video player volume on page load, avoiding the behavior some
	// sites do where it's lowered by default.
	const VOLUME_RESET_ENABLED = true;

    // Whether to wrap the search box for tags on sites that don't already do
    // it. This means it'll grow/shrink in height and the text within will wrap
    // around as you type, but otherwise it will behave the same way as the
    // original.
    const WRAP_TAGS_SEARCH_BOX = true;

    function main() {
        // If we need to wait for the page to finish loading first.
        // await new Promise(resolve => addEventListener("load", resolve));

        const wrapper = (() => {
            const hostname = window.location.hostname;
            switch (hostname) {
                case "rule34.xxx":
                    return new WrapperR();
                case "e621.net":
                    return new WrapperE();
                case "gelbooru.com":
                    return new WrapperG();
                case "realbooru.com":
                    return new WrapperRB();
                case "booru.allthefallen.moe":
                    return new WrapperA();
                default:
                    throw new Error(`Unknown hostname: ${hostname}`);
            }
        })();

        wrapper.applyOriginalImage();
        wrapper.applyCss();
        wrapper.applySpecialFixes();

		if (ZOOM_HOOK_ENABLED) {
        	wrapper.applyZoomHook();
		}

		if (VOLUME_RESET_ENABLED) {
	        wrapper.applyVolume();
		}
    }

    /** @returns {HTMLElement | null} */
    function findSibling(
        /** @type {HTMLElement} */ element,
        /** @type {(element: HTMLElement) => boolean} */ predicate,
    ) {
        console.log("Looking for siblings of", element);
        console.log(element.nextElementSibling);

        for (
            let sibling = element.nextElementSibling;
            sibling !== null;
            sibling = sibling.nextElementSibling
        ) {
            console.log("Looking at sibling", sibling);
            if (predicate(sibling)) {
                return sibling;
            }
        }

        return null;
    }

    /** @returns {HTMLTextAreaElement} */
    function replaceTextInputWithTextArea(
        /** @type {HTMLInputElement} */ textInput,
    ) {
        const textArea = document.createElement("textarea");
        textArea.name = "tags";
        textArea.style.height = "auto";
        textArea.value = textInput.value;
        textArea.autocomplete = "off";
        textArea.autocorrect = "off";
        textArea.spellcheck = false;
        textArea.rows = 1;
        textArea.wrap = "soft";
        textArea.style.width = "100%";
        textArea.style.height = "auto";
        textArea.style.padding = 0;
        textArea.style.boxSizing = "border-box";
        textArea.style.resize = "none";
        textArea.style.overflow = "hidden";
        textArea.setAttribute("aria-autocomplete", "list");
        textArea.addEventListener("keydown", e => {
            if (e.key !== "Enter") {
                return;
            }

            const suggestionsList = textArea.nextElementSibling;
            if (suggestionsList?.tagName === "UL" &&
                !suggestionsList.hasAttribute("hidden")
            ) {
                for (const suggestion of suggestionsList.children) {
                    if (suggestion.getAttribute("aria-selected") === "true") {
                        return;
                    }
                }
            }

            e.preventDefault();
            textArea.form.requestSubmit();
        });

        function fixHeight() {
            const style = getComputedStyle(textArea);
            const borders =
                parseFloat(style.borderTopWidth) +
                parseFloat(style.borderBottomWidth);
            textArea.style.height = "auto";
            textArea.style.height = `${textArea.scrollHeight + borders}px`;
        }
        textArea.addEventListener("input", () => fixHeight());

        textInput.replaceWith(textArea);
        fixHeight();
        return textArea;
    }

    class WrapperBase {
        constructor() {
            this.media = this._getImageElement();
            this._isVideo = false;
            this._needsSpecialFixes = true;

            if (this.media === null) {
                this._isVideo = true;
                this.media = this._getVideoElement();
            }

            const title = this._tryGetPageTitle();
            if (title !== null) {
                document.title = title;
            }
        }

        applyOriginalImage() {
            if (this._isVideo) {
                return;
            }

            const url = this._tryGetOriginalImageUrl();
            if (!url) {
                console.log("Unable to find original image URL (might not be necessary)");
                return;
            }

            this.media.src = url;
        }

        applyCss() {
            const style = document.createElement("style");
            style.textContent = this._getCss();
            document.head.append(style);
        }

        applyZoomHook() {
            this.media.addEventListener("mousemove", e => {
				// Prevent Imagus from showing a popup, we don't need it.
				e.stopPropagation();
            });

			this.media.addEventListener("wheel", e => {
				e.preventDefault();

				function parse(name) {
					const value = e.target.style.getPropertyValue(name);
					if (value.length === 0) {
						return 0;
					}

					return parseFloat(value);
				}

				const x = parse("--x");
				const y = parse("--y");


				const lineHeight = parseFloat(getComputedStyle(e.target).lineHeight) || 16;

				const px = e.deltaY * (
					e.deltaMode === WheelEvent.DOM_DELTA_LINE
						? lineHeight
						: e.deltaMode === WheelEvent.DOM_DELTA_PAGE
							? e.target.clientHeight
							: 1
			    );

				const scale = Math.max(
					e.target.clientWidth / e.target.naturalWidth,
					e.target.clientHeight / e.target.naturalHeight,
				);
				const overflowX = e.target.naturalWidth * scale - e.target.clientWidth;
				const overflowY = e.target.naturalHeight * scale - e.target.clientHeight;

				const stepX = overflowX > 0 ? (px / overflowX) * ZOOM_HOOK_PIXELS_TO_SCROLL : 0;
				const stepY = overflowY > 0 ? (px / overflowY) * ZOOM_HOOK_PIXELS_TO_SCROLL : 0;

				e.target.style.setProperty("--x", `${clamp(x + stepX, 0, 100)}%`);
				e.target.style.setProperty("--y", `${clamp(y + stepY, 0, 100)}%`);
			});

			this.media.addEventListener("click", () => {
				this.media.classList.toggle("image-modified--zoom");

				if (this.media.classList.contains("image-modified--zoom")) {
					// Enable animations only after we zoom in.
					// 10ms should be enough time for the browser to have already zoomed in the image.
					setTimeout(() => this.media.classList.add("image-modified--can-transition"), 10);
				} else {
					// Immediately disable animations when not zoomed in.
					this.media.classList.remove("image-modified--can-transition");
				}
			});
        }

        applySpecialFixes() {}

        applyVolume() {
            if (!this._isVideo) return;

            this._getVideoPlayerElement().volume = 1;
        }

        _getCss() {
            const mediaSelectors = this._getCssMediaSelectors();
            return `
:root {
    --content-width: 60vw;
    --rest-width: calc(100vw - var(--content-width));
}

body {
    width: var(--rest-width);
}

${mediaSelectors.join(",")} {
    background: black;
    position: fixed;
    right: 0;
    top: 0;
    width: var(--content-width) !important;
    height: 100vh !important;
    max-width: unset !important;
    object-fit: contain;
    image-rendering: high-quality;
    //object-position: 0% 0%;
}

${mediaSelectors.map(x => `${x}.image-modified--zoom:not(:fullscreen)`).join(",")} {
    object-fit: cover;
    object-position: var(--x, 0%) var(--y, 0%);
}

.image-modified--can-transition {
  	transition: object-position ${ZOOM_HOOK_TRANSITION_MS}ms;
}

${this._getCssResizeSelector()}
{
    display: none !important;
}
            `;
        }

        _tryGetOriginalImageUrl() {
            throw notImplementedError();
        }

        _getCssMediaSelectors() {
            throw notImplementedError();
        }

        _getCssResizeSelector() {
            throw notImplementedError();
        }

        _getImageElement() {
            throw notImplementedError();
        }

        _getVideoElement() {
            throw notImplementedError();
        }

        _getVideoPlayerElement() {
            if (!this._isVideo) {
                throw new Error("Media is not a video");
            }

            return this.media;
        }

        _tryGetPageTitle() {
            return null;
        }
    }

    class WrapperR extends WrapperBase {
        #player;
        #isPost;

        constructor() {
            super();
            this.#isPost = window.location.href.includes("s=view");

            if (!this.#isPost) {
                return;
            }

            if (this._isVideo) {
                this.#player = document.getElementById("gelcomVideoPlayer");
            }

            if (this.media === null) {
                const restored = this._tryRestoreRemovedMedia();
                if (restored === undefined) {
                    return;
                }

                this.media = restored.media;
                this._isVideo = restored.isVideo;
            }
        }

        applyOriginalImage() {
            if (this.#isPost) {
                super.applyOriginalImage();
            }
        }

        applyZoomHook() {
            if (this.#isPost) {
                super.applyZoomHook();
            }
        }

        applyVolume() {
            if (this.#isPost) {
                super.applyVolume();
            }
        }

        applySpecialFixes() {
            if (WRAP_TAGS_SEARCH_BOX) {
                this._fixSearchBar();
            }

            if (this.#isPost && this._isVideo) {
                this._fixVideoPlayer();
            }
        }

        _fixSearchBar() {
            const textField = document.getElementsByName("tags")[0];
            if (textField !== undefined) {
                replaceTextInputWithTextArea(textField);
            }
        }

        _fixVideoPlayer() {
            const overlay = document.getElementById("fluid_video_wrapper_gelcomVideoPlayer");
            this.media.prepend(this.#player);
            this.#player.id = "gelcomVideoPlayer-modified";
            this.#player.setAttribute("controls", "");
            overlay.style.display = "none";
        }

        _getCss() {
            if (!this.#isPost) {
                return "";
            }

            return `${super._getCss()}
.sidebarRight.verticalFlexWithMargins {
    display: none;
}`;
        }

        _getCssMediaSelectors() {
            return ["#image", "#gelcomVideoPlayer-modified"];
        }

        _getCssResizeSelector() {
            return "#resized_notice";
        }

        _getImageElement() {
            return document.getElementById("image");
        }

        _getVideoElement() {
            return document.getElementById("gelcomVideoContainer");
        }

        _getVideoPlayerElement() {
            return this.#player;
        }

        _tryGetOriginalImageUrl() {
            return [...document.getElementsByTagName("a")]
                .filter(x => x.textContent === "Original image")[0]
                ?.href;
        }

        _tryRestoreRemovedMedia() {
            const url = [...document.getElementsByTagName("a")]
              .filter(x => x.textContent === "Original image")[0]?.href;
            const isVideo = [...document.querySelectorAll("li.tag-type-metadata.tag > a:nth-child(2)")]
              .filter(x => x.textContent === "video")[0] !== undefined;

            if (!url) {
                console.error("Unable to find removed media source");
                return undefined;
            }

            let media;
            if (isVideo) {
                media = document.createElement("video");
                media.id = "image";
                media.src = url;
                media.controls = "";
                media.loop = "";
            } else {
                media = document.createElement("img");
                media.id = "image";
                media.src = url;
            }

            document.body.append(media);

            return { media, isVideo };
        }
    }

    class WrapperE extends WrapperBase {
		constructor() {
			super();
			this._isVideo = this.media instanceof HTMLVideoElement;
		}

        applyOriginalImage() {
            super.applyOriginalImage();

            // Prevent image from being downsized by their JS.
            this.media.id = "image-modified";
        }

		applySpecialFixes() {
			if (!this._isVideo) {
				return;
			}

			const video = this.media;
			video.controls = true;
			console.log("Restored controls");

			const observer = new MutationObserver(() => {
				if (video.controls !== true) {
					video.controls = true;
					console.log("Restored controls");
				}
			});
			observer.observe(video, {
				attributes: true,
				attributeFilter: ["controls"],
			});
		}

        _tryGetOriginalImageUrl() {
            return document.getElementById("image-resize-link")?.href;
        }

        _getCss() {
            return `${super._getCss()}
body {
  position: absolute;
  left: 0;
  top: 0;
}

#image-modified {
  pointer-events: unset !important;
}
            `;
        }

        _getCssMediaSelectors() {
            return ["#image-modified"];
        }

        _getCssResizeSelector() {
            return "#image-resize-notice";
        }

        _getImageElement() {
            return document.getElementById("image");
        }

        _getVideoElement() {
            return this._getImageElement();
        }
    }

    class WrapperG extends WrapperBase {
        _tryGetOriginalImageUrl() {
            return [...document.getElementsByTagName("a")]
              .filter(x => x.textContent === "Original image")[0];
        }

        _getCssMediaSelectors() {
            return ["#image", "#gelcomVideoPlayer"];
        }

        _getCssResizeSelector() {
            return "#resize-link";
        }

        _getImageElement() {
            return document.getElementById("image");
        }

        _getVideoElement() {
            return document.getElementById("gelcomVideoPlayer");
        }
    }

    class WrapperRB extends WrapperBase {
        #isPost;

        constructor() {
            super();
            this.#isPost = window.location.href.includes("s=view");
        }

        applyOriginalImage() {
            if (this.#isPost) {
                super.applyOriginalImage();
            }
        }

        applyCss() {
            if (this.#isPost) {
                super.applyCss();
            }
        }

        applyZoomHook() {
            if (this.#isPost) {
                super.applyZoomHook();
            }
        }

        applyVolume() {
            if (this.#isPost) {
                super.applyVolume();
            }
        }

        _tryGetOriginalImageUrl() {
            return null;
        }

        _getCssMediaSelectors() {
            return ["#image", "#gelcomVideoPlayer"];
        }

        _getCssResizeSelector() {
            return "#resize-link";
        }

        _getImageElement() {
            return document.getElementById("image");
        }

        _getVideoElement() {
            return document.getElementById("gelcomVideoPlayer");
        }

        _tryGetPageTitle() {
            const tags = document.getElementById("tags");
            if (tags !== null) {
                return `Realbooru - ${tags.textContent}`;
            }

            const url = new URLSearchParams(window.location.href);
            if (url.has("tags")) {
                const urlTags = url.getAll("tags");
                if (urlTags.length === 0) {
                    return null;
                }

                return `Realbooru / ${urlTags.join(" ")}`;
            }

            return null;
        }
    }

    class WrapperA extends WrapperBase {
        #isPost = false;

        constructor() {
            super();
            this.#isPost = window.location.href.match(/posts\/\d+/) !== null;
            console.log("isPost", this.#isPost);
        }

        applyZoomHook() {
            if (this.#isPost) {
                super.applyZoomHook();
            }
        }

        applyVolume() {
            if (this.#isPost) {
                super.applyVolume();
            }
        }

        applyOriginalImage() {
            if (!this.#isPost) {
                return;
            }

            super.applyOriginalImage();

            // Prevent image from being downsized by their JS.
            this.media.id = "image-modified";
        }

        applySpecialFixes() {
            if (!WRAP_TAGS_SEARCH_BOX) {
                return;
            }

            const textInput = document.getElementById("tags");
            if (textInput !== null) {
                replaceTextInputWithTextArea(textInput);
            }
        }

        _tryGetOriginalImageUrl() {
            return document.getElementById("image-resize-link")?.href;
        }

        _getCss() {
            if (!this.#isPost) {
                return "";
            }

            return `${super._getCss()}
body {
    position: absolute;
    left: 0;
    top: 0;
}
            `;
        }

        _getCssMediaSelectors() {
            return ["#image-modified"];
        }

        _getCssResizeSelector() {
            return "#image-resize-notice";
        }

        _getImageElement() {
            return document.getElementById("image");
        }

        _getVideoElement() {
            return this._getImageElement();
        }
    }

    function clamp(value, min, max) {
        return Math.max(min, Math.min(value, max));
    }

    function notImplementedError() {
        return new Error("Not implemented");
    }

	main();
})();
