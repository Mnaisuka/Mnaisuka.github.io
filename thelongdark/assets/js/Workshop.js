const params = new URLSearchParams(window.location.search);

const workshop = params.get('workshop', false);

console.log(workshop); // "true"

if (workshop) {
    // 创意工坊方式
    /* await new Promise(resolve => {
        window.addEventListener('pywebviewready', resolve, { once: true });
    }); */
    window.addEventListener('pywebviewready', webviewInit, { once: true });
    function webviewInit(e) {
        console.log("已连接至后端", e);
        injectionStyle(); // 注入风格
        document.querySelectorAll('a.mod-link.mod-download').forEach(el => {
            el.querySelector("span").innerText = "安装";
        });
        document.addEventListener('click', function (e) {
            const target = e.target.closest('a.mod-link.mod-download');
            if (target) {
                e.preventDefault();              // 阻止默认跳转
                e.stopPropagation();             // 阻止事件继续冒泡
                e.stopImmediatePropagation();    // 阻止同元素后续监听器执行
                installation(e);
            }
        }, true);
        function installation(e) {
            console.log(e.target);
            console.log(e.target.closest('.mod-item').id);
            const mods = app.data.modList;
            const targetID = e.target.closest('.mod-item').id;
            if (!targetID) {
                console.log("未知错误", mods, targetID);
                alert("未知错误");
            } else {
                var missing = generateModManifest(
                    mods[targetID]
                );

                console.log(missing);
                

            }
        }



    }
    function injectionStyle() {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = '/thelongdark/assets/css/workshop.css';
        document.head.appendChild(link);
    }
}




/**
 * 清单生成器
 *
 * @param {Object|string} modOrId 模组对象或模组 ID
 * @param {Object} options 可选配置
 * @param {Object} options.modList 模组目录，默认 app.data.modList
 *
 * @returns {{
 *   manifest: Object,
 *   missingDependencies: string[],
 *   unavailableMods: string[],
 *   json: string
 * }}
 */
function generateModManifest(modOrId, options) {
    options = options || {};

    var modList = options.modList ||
        (window.app && app.data && app.data.modList);

    if (!modList) {
        throw new Error("模组目录尚未加载");
    }

    var manifest = Object.create(null);
    var visited = new Set();

    var missingDependencies = [];
    var missingDependencyIds = new Set();

    var unavailableMods = [];
    var unavailableModIds = new Set();

    // 统一 ID 格式
    function normalizeId(value) {
        return String(value || "")
            .toLowerCase()
            .replace(/[\s_-]/g, "");
    }

    // 根据 ID 或别名查找模组
    function findMod(id) {
        var normalized = normalizeId(id);
        var keys = Object.keys(modList);

        for (var i = 0; i < keys.length; i++) {
            if (normalizeId(keys[i]) === normalized) {
                return {
                    id: keys[i],
                    mod: modList[keys[i]]
                };
            }
        }

        for (var j = 0; j < keys.length; j++) {
            var mod = modList[keys[j]];

            if ((mod.aliases || []).some(function (alias) {
                return normalizeId(alias) === normalized;
            })) {
                return {
                    id: keys[j],
                    mod: mod
                };
            }
        }

        return null;
    }

    // 解析 GitHub 仓库地址
    function getGitHubRepoArgs(downloadURL) {
        if (!downloadURL) return null;

        try {
            var url = new URL(downloadURL);

            if (url.hostname.toLowerCase() !== "github.com") {
                return null;
            }

            var parts = url.pathname.split("/").filter(Boolean);

            if (parts.length < 2) return null;

            var owner = decodeURIComponent(parts[0]);
            var repo = decodeURIComponent(parts[1])
                .replace(/\.git$/i, "");

            if (!owner || !repo) return null;

            return [owner, repo];
        } catch (error) {
            console.error("解析 GitHub 地址失败：", downloadURL, error);
            return null;
        }
    }

    // 添加唯一反馈
    function addUnique(list, ids, id, name) {
        var normalized = normalizeId(id);

        if (ids.has(normalized)) return;

        ids.add(normalized);
        list.push(name);
    }

    // 递归生成模组清单
    function addMod(modId, mod) {
        var normalizedId = normalizeId(modId);

        if (visited.has(normalizedId)) return;

        visited.add(normalizedId);

        // 先处理所有前置
        (mod.deps || []).forEach(function (dependencyName) {
            var dependency = findMod(dependencyName);

            if (!dependency) {
                addUnique(
                    missingDependencies,
                    missingDependencyIds,
                    dependencyName,
                    dependencyName
                );
                return;
            }

            addMod(dependency.id, dependency.mod);
        });

        // 解析下载地址
        var args = getGitHubRepoArgs(mod.downloadURL);

        if (!args) {
            addUnique(
                unavailableMods,
                unavailableModIds,
                modId,
                mod.displayName || mod.name || modId
            );
            return;
        }

        manifest[mod.displayName || mod.name || modId] = {
            "Description": mod.description || "",
            "Args": args
        };
    }

    // 解析传入的根模组
    var root;

    if (typeof modOrId === "string") {
        root = findMod(modOrId);
    } else if (modOrId && typeof modOrId === "object") {
        // 优先通过对象引用定位目录中的真实 ID
        var keys = Object.keys(modList);
        var rootId = null;

        for (var i = 0; i < keys.length; i++) {
            if (modList[keys[i]] === modOrId) {
                rootId = keys[i];
                break;
            }
        }

        // 对象不属于目录时，尝试通过自身 ID 或名称定位
        if (!rootId) {
            rootId = modOrId.id ||
                modOrId.modId ||
                modOrId.name ||
                modOrId.displayName;
        }

        root = {
            id: rootId || "root",
            mod: modOrId
        };
    }

    if (!root || !root.mod) {
        throw new Error("找不到指定模组，请检查传入的模组对象或 ID");
    }

    // 开始递归
    addMod(root.id, root.mod);

    // 保留原有汉化附加规则
    if (
        Object.hasOwn(manifest, "模组设置") ||
        Object.hasOwn(manifest, "模组组件")
    ) {
        manifest["模组汉化"] = {
            "Args": [
                "Mnaisuka",
                "Mnaisuka.github.io",
                "i10n"
            ]
        };
    }

    // 生成 JSON
    var json = JSON.stringify(manifest, null, 4);

    return {
        manifest: manifest,
        missingDependencies: missingDependencies,
        unavailableMods: unavailableMods,
        json: json
    };
};
