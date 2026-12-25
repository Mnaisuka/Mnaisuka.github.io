var UserState = function () {
	this.storageKey = "tld-mod-catalog-state-v1";
	this.favorites = new Set();
	this.downloaded = new Set();
	this.view = "all";
	this.pendingModId = null;
	this.noticeTimer = null;
	this.load();
	this.initEvents();
};

UserState.prototype = {
	load: function () {
		try {
			var stored = window.localStorage.getItem(this.storageKey);
			if (!stored) return;

			var state = JSON.parse(stored);
			this.favorites = new Set(Array.isArray(state.favorites) ? state.favorites : []);
			this.downloaded = new Set(Array.isArray(state.downloaded) ? state.downloaded : []);
		} catch (error) {
			console.error("Could not load saved mod catalog state.", error);
			this.showNotice("读取本地收藏和下载状态失败，本次页面会话仍可正常使用。");
		}
	},

	save: function () {
		try {
			window.localStorage.setItem(this.storageKey, JSON.stringify({
				favorites: Array.from(this.favorites),
				downloaded: Array.from(this.downloaded)
			}));
		} catch (error) {
			console.error("Could not save mod catalog state.", error);
			this.showNotice("无法保存到浏览器存储；请检查浏览器隐私设置或可用空间。");
		}
	},

	initEvents: function () {
		var _this = this;

		$(document).on("click", ".favorite-toggle", function (event) {
			event.preventDefault();
			event.stopPropagation();
			var modId = _this.getItemId($(this));
			if (!modId) return;

			if (_this.favorites.has(modId)) {
				_this.favorites.delete(modId);
			} else {
				_this.favorites.add(modId);
			}
			_this.save();
			_this.refresh();
		});

		$(document).on("click", ".catalog-view", function () {
			_this.view = $(this).attr("data-view");
			$(".catalog-view").removeClass("active").attr("aria-selected", "false");
			$(this).addClass("active").attr("aria-selected", "true");
			_this.updateManifestButton();
			if (app.filters) app.filters.applyFilters();
		});

		$(document).on("click", ".copy-favorites-manifest", function () {
			_this.copyFavoritesManifest().then(() => {
				console.log("copyFavoritesManifest - ok");
				setTimeout(() => { // 些许增加延迟,避免过快弹窗
					if (confirm(
						'已复制清单，是否要清空收藏？'
					)) {
						setTimeout(() => {
							document.querySelectorAll(".is-favorite").forEach(el => el.click());
						}, 700);
					} else {
						console.log('已复制清单，保留收藏');
					}
				}, 500);
			});
		});

		$(document).on("click", ".empty-show-all", function () {
			_this.view = "all";
			$(".catalog-view").removeClass("active").attr("aria-selected", "false");
			$(".catalog-view[data-view='all']").addClass("active").attr("aria-selected", "true");
			_this.updateManifestButton();
			if (app.filters) app.filters.applyFilters();
		});

		$(document).on("click", ".reset-downloaded", function () {
			if (!_this.downloaded.size) {
				_this.showNotice("目前没有已下载标记。");
				return;
			}
			if (!window.confirm("确定清除所有已下载标记吗？此操作不会删除电脑中的模组文件。")) return;
			_this.downloaded.clear();
			_this.save();
			_this.refresh();
			_this.showNotice("已清除所有已下载标记。");
		});

		$(document).on("click", "#modList .mod-download, .mod-modal .mod-download", function (event) {
			var modId = _this.getItemId($(this));
			if (!modId) return;
			var downloadUrl = $(this).attr("href");
			if (!downloadUrl || downloadUrl === "#") {
				event.preventDefault();
				_this.showNotice("这个模组暂时没有可用的下载链接。");
				return;
			}

			var missing = _this.collectMissingDependencies(modId);
			if (missing.length) {
				event.preventDefault();
				event.stopPropagation();
				_this.pendingModId = modId;
				_this.renderDependencyDialog(missing);
				return;
			}

			_this.markDownloaded(modId);
		});

		$(document).on("click", ".dependency-download", function () {
			var modId = $(this).attr("data-modid");
			var mod = app.data.modList[modId];
			if (!mod || !mod.downloadURL) return;
			_this.markDownloaded(modId);
			window.open(mod.downloadURL, "_blank", "noopener");
			_this.renderDependencyDialog(_this.collectMissingDependencies(_this.pendingModId));
		});

		$(document).on("click", ".deps-list-wrapper a[data-modid]", function () {
			_this.markDownloaded($(this).attr("data-modid"));
		});

		$(".dependency-continue").on("click", function () {
			var mod = app.data.modList[_this.pendingModId];
			if (mod && mod.downloadURL) {
				_this.markDownloaded(_this.pendingModId);
				window.open(mod.downloadURL, "_blank", "noopener");
			}
			_this.closeDependencyDialog();
		});

		$(".dependency-close, .dependency-cancel, .dependency-overlay").on("click", function () {
			_this.closeDependencyDialog();
		});

		$(document).on("keydown", function (event) {
			if (event.key === "Escape") {
				_this.closeDependencyDialog();
				_this.closeMobileFilters();
			}
			if (event.key === "/" && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) {
				event.preventDefault();
				$("#searchText").trigger("focus");
			}
		});

		$(".mobile-filter-toggle").on("click", function () {
			_this.toggleMobileFilters();
		});
		$(".filter-close").on("click", function () {
			_this.closeMobileFilters();
		});
		$(".filter-backdrop").on("click", function () {
			_this.closeMobileFilters();
		});
	},

	getItemId: function (element) {
		var item = element.closest(".mod-item");
		if (item.length) return item.attr("id");
		return $(".mod-modal-wrapper").attr("data-modid") || "";
	},

	decorateItem: function (item, modId) {
		var favorite = this.favorites.has(modId);
		var downloaded = this.downloaded.has(modId);
		item.find(".favorite-toggle")
			.toggleClass("is-favorite", favorite)
			.attr("aria-pressed", favorite ? "true" : "false")
			.find("span").text(favorite ? "已收藏" : "收藏");

		item.toggleClass("is-downloaded", downloaded);
		item.find(".mod-badges").find(".downloaded-badge").remove();
		if (downloaded) {
			item.find(".mod-badges").append('<div class="downloaded-badge"><i class="fas fa-check-circle" aria-hidden="true"></i> 已下载</div>');
		}
	},

	decorateModal: function (modId) {
		var favorite = this.favorites.has(modId);
		$(".mod-modal-wrapper .favorite-toggle")
			.toggleClass("is-favorite", favorite)
			.attr("aria-pressed", favorite ? "true" : "false")
			.find("span").text(favorite ? "已收藏" : "收藏");
	},

	markDownloaded: function (modId) {
		if (!modId || this.downloaded.has(modId)) return;
		this.downloaded.add(modId);
		this.save();
		this.refresh();
	},

	refresh: function () {
		var _this = this;
		$("#modList .mod-item").each(function () {
			_this.decorateItem($(this), $(this).attr("id"));
		});
		this.decorateModal($(".mod-modal-wrapper").attr("data-modid"));
		$(".catalog-view .view-count[data-count='all']").text($("#modList .mod-item").length);
		$(".catalog-view .view-count[data-count='favorites']").text($("#modList .mod-item").filter(function () {
			return _this.favorites.has(this.id);
		}).length);
		$(".catalog-view .view-count[data-count='downloaded']").text($("#modList .mod-item").filter(function () {
			return _this.downloaded.has(this.id);
		}).length);
		$("#catalog-total").text($("#modList .mod-item").length);
		if (app.filters) app.filters.applyFilters();
	},

	updateManifestButton: function () {
		$(".copy-favorites-manifest").prop("hidden", this.view !== "favorites");
	},

	copyFavoritesManifest: function () {
		var _this = this;
		if (!this.favorites.size) {
			this.showNotice("请先收藏至少一个模组，再生成清单。");
			return;
		}
		if (!app.data || !app.data.modList) {
			console.error("Could not build favorites manifest: mod catalog is unavailable.");
			this.showNotice("模组目录尚未加载，暂时无法生成清单。");
			return;
		}

		var manifest = Object.create(null);
		var visited = new Set();
		var missingDependencies = [];
		var missingDependencyIds = new Set();
		var missingFavorites = [];
		var missingFavoriteIds = new Set();
		var unavailableMods = [];
		var unavailableModIds = new Set();

		function addUnique(list, ids, id, name) {
			var normalizedId = _this.normalizeId(id);
			if (ids.has(normalizedId)) return;
			ids.add(normalizedId);
			list.push(name);
		}

		function addMod(modId, mod) {
			var normalizedId = _this.normalizeId(modId);
			if (visited.has(normalizedId)) return;
			visited.add(normalizedId);

			(mod.deps || []).forEach(function (dependencyName) {
				var dependency = _this.findMod(dependencyName);
				if (!dependency) {
					addUnique(missingDependencies, missingDependencyIds, dependencyName, dependencyName);
					return;
				}
				addMod(dependency.id, dependency.mod);
			});

			var args = _this.getGitHubRepoArgs(mod.downloadURL);
			if (!args) {
				addUnique(unavailableMods, unavailableModIds, modId, mod.displayName || mod.name || modId);
				return;
			}

			manifest[mod.displayName || mod.name || modId] = {
				"Description": mod.description || "",
				"Download": mod.downloadURL,
				"Args": args
			};
			console.log(manifest);
		}

		Array.from(this.favorites).forEach(function (favoriteId) {
			var favorite = _this.findMod(favoriteId);
			if (!favorite) {
				addUnique(
					missingFavorites,
					missingFavoriteIds,
					favoriteId,
					favoriteId
				);
				return;
			}
			addMod(favorite.id, favorite.mod);
		});

		if (Object.hasOwn(manifest, '模组设置') || Object.hasOwn(manifest, '模组组件')) {
			manifest["模组汉化"] = {
				"Args": [
					"Mnaisuka",
					"Mnaisuka.github.io",
					"i10n"
				]
			};
		} // 仅前置包含的时候才携带汉化

		var feedback = [];
		if (missingDependencies.length) {
			feedback.push("缺少前置模组：" + missingDependencies.join("、"));
		}
		if (missingFavorites.length) {
			feedback.push("目录中找不到收藏模组：" + missingFavorites.join("、"));
		}
		if (unavailableMods.length) {
			feedback.push("无法解析 GitHub 地址：" + unavailableMods.join("、"));
		}

		return new Promise((resolve) => {
			/* $.getJSON("/thelongdark/fix.json", function (fixMods) {
				try {
					console.log(fixMods);
					for (const key in manifest) {
						if (Object.hasOwn(fixMods, key)) {
							manifest[key]["Args"].push(fixMods[key]["tag"]);
							console.log("追加标签", key, fixMods[key]["tag"]);
						}
					}

					_this.copyTextToClipboard(
						JSON.stringify(manifest, null, 4),
						feedback.length ? "清单已复制，但" + feedback.join("；") : "已复制收藏模组清单（包括前置模组）。"
					);
					resolve(manifest)
				} finally {
					resolve(false)
				}
			}) */
			try {
				let fixMods = { // 补丁1
					"快速旅行": {
						"tag": "fast-travel/1.0.1"
					},
					"存档备份": {
						"tag": "save-backup/1.4.1"
					},
					"显示交易者信任度": {
						"tag": "show-trader-trust/1.0.2"
					},
					"探索时自动绘制地图": {
						"tag": "auto-fill-map-on-explore/1.1.0"
					}
				};
				console.log(fixMods);
				for (const key in manifest) {
					if (Object.hasOwn(fixMods, key)) {
						manifest[key]["Args"].push(fixMods[key]["tag"]);
						console.log("追加标签", key, fixMods[key]["tag"]);
					}
				}

				_this.copyTextToClipboard(
					JSON.stringify(manifest, null, 4),
					feedback.length ? "清单已复制，但" + feedback.join("；") : "已复制收藏模组清单（包括前置模组）。"
				);
				resolve(manifest)
			} finally {
				resolve(false)
			}
		})
	},

	getGitHubRepoArgs: function (downloadURL) {
		if (!downloadURL) return null;

		try {
			var url = new URL(downloadURL);
			if (url.hostname.toLowerCase() !== "github.com") return null;
			var pathParts = url.pathname.split("/").filter(Boolean);
			if (pathParts.length < 2) return null;
			var repo = decodeURIComponent(pathParts[1]).replace(/\.git$/i, "");
			if (!pathParts[0] || !repo) return null;
			return [decodeURIComponent(pathParts[0]), repo];
		} catch (error) {
			console.error("Could not parse mod GitHub URL.", downloadURL, error);
			return null;
		}
	},


	copyTextToClipboard: function (text, successMessage) {
		var _this = this;
		var clipboard = window.navigator.clipboard;

		// 复制失败时使用 SweetAlert2 提示手动复制
		function showManualCopy(error) {
			if (error) {
				console.error("Could not copy favorites manifest to clipboard.", error);
			}

			Swal.fire({
				title: "复制失败",
				text: "请手动复制以下内容",
				input: "textarea",
				inputValue: text,
				inputAttributes: {
					"aria-label": "需要手动复制的内容",
					"spellcheck": "false"
				},
				showCancelButton: false,
				confirmButtonText: "完成",
				didOpen: function () {
					var textarea = Swal.getInput();
					if (textarea) {
						textarea.focus();
						textarea.select();
					}
				}
			});
		}

		if (window.isSecureContext &&
			clipboard &&
			typeof clipboard.writeText === "function") {
			try {
				clipboard.writeText(text).then(function () {
					_this.showNotice(successMessage);
				}).catch(showManualCopy);
			} catch (error) {
				showManualCopy(error);
			}
			return;
		}

		// 兼容旧浏览器
		var textarea = document.createElement("textarea");
		textarea.value = text;
		textarea.setAttribute("readonly", "");
		textarea.style.position = "fixed";
		textarea.style.opacity = "0";
		document.body.appendChild(textarea);
		textarea.select();

		var copied = false;
		try {
			copied = document.execCommand("copy");
		} catch (error) {
			console.error("Could not copy favorites manifest to clipboard.", error);
		}

		document.body.removeChild(textarea);

		if (!copied) {
			showManualCopy();
			return;
		}

		this.showNotice(successMessage);
	},


	collectMissingDependencies: function (modId) {
		var _this = this;
		var missing = [];
		var visited = new Set();
		var listed = new Set();
		var mod = app.data.modList[modId];

		function visit(currentMod) {
			(currentMod.deps || []).forEach(function (dependencyName) {
				var dependencyId = _this.normalizeId(dependencyName);
				if (visited.has(dependencyId)) return;
				visited.add(dependencyId);

				var entry = _this.findMod(dependencyId);
				var dependency = entry && entry.mod;
				if (!dependency) {
					if (!listed.has(dependencyId)) {
						listed.add(dependencyId);
						missing.push({ id: dependencyId, name: dependencyName, mod: null });
					}
					return;
				}

				if (_this.downloaded.has(entry.id)) return;
				visit(dependency);
				if (!listed.has(dependencyId)) {
					listed.add(dependencyId);
					missing.push({ id: entry.id, name: dependency.displayName || dependency.name, mod: dependency });
				}
			});
		}

		if (mod) visit(mod);
		return missing;
	},

	normalizeId: function (value) {
		return String(value || "").toLowerCase().replace(/[\s_-]/g, "");
	},

	findMod: function (id) {
		var normalized = this.normalizeId(id);
		var keys = Object.keys(app.data.modList);
		for (var index = 0; index < keys.length; index++) {
			if (this.normalizeId(keys[index]) === normalized) {
				return { id: keys[index], mod: app.data.modList[keys[index]] };
			}
		}
		for (var aliasIndex = 0; aliasIndex < keys.length; aliasIndex++) {
			var mod = app.data.modList[keys[aliasIndex]];
			if ((mod.aliases || []).some(function (alias) {
				return this.normalizeId(alias) === normalized;
			}, this)) {
				return { id: keys[aliasIndex], mod: mod };
			}
		}
		return null;
	},

	renderDependencyDialog: function (missing) {
		var list = $(".dependency-items").empty();
		var _this = this;
		missing.forEach(function (dependency) {
			var row = $("<li></li>");
			var details = $("<span class='dependency-name'></span>").text(dependency.name);
			row.append(details);
			if (dependency.mod && dependency.mod.downloadURL) {
				row.append($("<button class='dependency-download' type='button'></button>")
					.attr("data-modid", dependency.id)
					.html('<i class="fas fa-download" aria-hidden="true"></i> 下载'));
			} else {
				row.append($("<span class='dependency-unavailable'></span>").text("目录中暂无下载链接"));
			}
			list.append(row);
		});

		var allResolved = missing.length === 0;
		$(".dependency-continue").prop("disabled", !allResolved);
		$(".dependency-intro").text(
			missing.length
				? "目标模组依赖 " + missing.length + " 项尚未标记下载的前置模组。"
				: "前置模组已标记完成，可以继续下载。"
		);
		$("#dependency-dialog").addClass("is-open").attr("aria-hidden", "false");
		$(".dependency-close").trigger("focus");
	},

	closeDependencyDialog: function () {
		$("#dependency-dialog").removeClass("is-open").attr("aria-hidden", "true");
		this.pendingModId = null;
	},

	toggleMobileFilters: function () {
		$("body").toggleClass("filters-open");
		$(".mobile-filter-toggle").attr("aria-expanded", $("body").hasClass("filters-open") ? "true" : "false");
	},

	closeMobileFilters: function () {
		$("body").removeClass("filters-open");
		$(".mobile-filter-toggle").attr("aria-expanded", "false");
	},

	showNotice: function (message) {
		var _this = this;
		$("#app-notice").text(message).addClass("is-visible");
		window.clearTimeout(this.noticeTimer);
		this.noticeTimer = window.setTimeout(function () {
			$("#app-notice").removeClass("is-visible");
		}, Math.min(12000, Math.max(4200, message.length * 80)));
	}
};
