/**
 * AE Local Toolkit - 工程整理模块
 * 根据预定义规则自动分类 AE 项目中的素材至对应文件夹，
 * 支持多方案管理、嵌套文件夹、空文件夹清理等功能
 */
AELocalToolkit = AELocalToolkit || {};
AELocalToolkit.organizer = (function () {
  var organizing = false;

  function createSummary() {
    return {
      ok: true,
      moved: 0,
      skipped: 0,
      errors: 0,
      removedEmptyFolders: 0,
      ignoredMainComp: 0,
      folders: [],
      messages: []
    };
  }

  function incrementFolder(run, folderPath) {
    var key = "$" + folderPath;
    var entry = run.folderCounts[key];
    if (!entry) {
      entry = run.folderCounts[key] = {path: folderPath, count: 0};
      run.summary.folders.push(entry);
    }
    entry.count++;
  }

  function folderRecord(run, item) {
    var key = "$" + item.id;
    if (!run.folders[key]) {
      run.folders[key] = {item: item, name: item.name, children: [], names: {}, duplicateNames: {}};
    }
    return run.folders[key];
  }

  function indexChildFolder(parent, child) {
    var key = "$" + child.name;
    if (!parent.names[key]) parent.names[key] = child;
    else if (!parent.orderRead) parent.duplicateNames[key] = true;
    child.parent = parent;
    child.order = parent.children.length;
    parent.children.push(child);
  }

  // The project collection and a folder collection need not order siblings the same way.
  // Read the native order only when the old first-match rule needs a tie-break.
  function readChildOrder(run, parent) {
    if (parent.orderRead) return;
    var children = [], names = {}, count = parent.item.numItems;
    for (var i = 1; i <= count; i++) {
      var item = parent.item.item(i);
      if (!(item instanceof FolderItem)) continue;
      var folder = run.folders["$" + item.id];
      var key = "$" + folder.name;
      folder.order = children.length;
      children.push(folder);
      if (!names[key]) names[key] = folder;
    }
    parent.children = children;
    parent.names = names;
    parent.orderRead = true;
  }

  function findChildFolder(run, parent, name) {
    var key = "$" + name;
    if (!parent.orderRead && parent.duplicateNames[key]) readChildOrder(run, parent);
    return parent.names[key];
  }

  function addFolder(run, parent, name) {
    // Using the destination collection avoids creating the folder at root and moving it.
    var collection = parent.collection || (parent.collection = parent.item.items);
    var child = folderRecord(run, collection.addFolder(name));
    indexChildFolder(parent, child);
    return child;
  }

  function normalizePath(path) {
    var parts = String(path || "").replace(/\\/g, "/").split("/");
    var clean = [];
    for (var i = 0; i < parts.length; i++) {
      var part = parts[i].replace(/^\s+|\s+$/g, "");
      if (part) clean.push(part);
    }
    return clean.join("/");
  }

  function getOrCreateFolderPath(run, folderPath) {
    var parts = folderPath.split("/");
    var parent = run.root;
    for (var i = 0; i < parts.length; i++) {
      parent = findChildFolder(run, parent, parts[i]) || addFolder(run, parent, parts[i]);
    }
    parent.reserved = true;
    return parent;
  }

  function getFootageFile(item) {
    try {
      return item.file;
    } catch (e) {
      return null;
    }
  }

  function getFileExtension(file) {
    try {
      if (!file) return "";
      var name = file.name || "";
      var dot = name.lastIndexOf(".");
      return dot < 0 ? "" : name.slice(dot + 1).toUpperCase();
    } catch (e) {
      return "";
    }
  }

  function getPhotoshopSource(run, file, ext) {
    if (ext !== "PSD" && ext !== "PSB") return null;
    try {
      // 用磁盘源路径识别同一文件，不能使用可重命名的图层素材名称。
      var rawPath = String(file.fsName || "");
      if (!rawPath) return null;
      // Consecutive layers often come from the same file. Reuse its normalized path.
      var lastSource = run.lastPhotoshopSource;
      if (lastSource && lastSource.rawPath === rawPath) return lastSource;
      var path = rawPath.replace(/\\/g, "/");
      var name = path.slice(path.lastIndexOf("/") + 1);
      var key = path;
      if (run.windows || /^[a-z]:\//i.test(path) || /^\/\//.test(path)) {
        key = key.toLowerCase();
      }
      return run.lastPhotoshopSource = { rawPath: rawPath, key: "$" + key, name: name };
    } catch (e) {
      return null;
    }
  }

  function changePhotoshopCount(info, source, delta) {
    info.size += delta;
    if (!source) return;
    var previous = info.counts[source.key] || 0;
    var count = previous + delta;
    if (count === 0) {
      delete info.counts[source.key];
      info.distinctSources--;
    } else {
      info.counts[source.key] = count;
      if (previous === 0) info.distinctSources++;
    }
    info.photoshopItems += delta;
  }

  function indexPhotoshopSource(folder) {
    var info = folder.photoshop;
    if (info.distinctSources !== 1 || info.size !== info.photoshopItems) {
      info.sourceKey = null;
      return;
    }
    if (info.sourceKey && info.counts[info.sourceKey]) return;
    for (var key in info.counts) {
      if (!Object.prototype.hasOwnProperty.call(info.counts, key)) continue;
      info.sourceKey = key;
      var candidates = info.sources[key] || (info.sources[key] = []);
      candidates.push(folder);
      break;
    }
  }

  function indexPhotoshopFolder(run, folder, sources) {
    if (!folder.original) {
      // Newly created groups receive items from the fixed snapshot but never lose them.
      folder.photoshop = {size: 0};
      return;
    }
    var info = folder.photoshop = {size: 0, photoshopItems: 0, distinctSources: 0, counts: {}, sources: sources};
    var count = folder.item.numItems;
    if (count) run.indexedExistingPhotoshopFolders = true;
    for (var i = 1; i <= count; i++) {
      var file = getFootageFile(folder.item.item(i));
      changePhotoshopCount(info, getPhotoshopSource(run, file, getFileExtension(file)), 1);
    }
    indexPhotoshopSource(folder);
  }

  function pushAvailableSlot(slots, suffix) {
    var index = slots.length;
    while (index > 0) {
      var parent = Math.floor((index - 1) / 2);
      if (slots[parent] <= suffix) break;
      slots[index] = slots[parent];
      index = parent;
    }
    slots[index] = suffix;
  }

  function discardAvailableSlot(slots) {
    var last = slots.pop();
    if (!slots.length) return;
    var index = 0;
    while (index * 2 + 1 < slots.length) {
      var child = index * 2 + 1;
      if (child + 1 < slots.length && slots[child + 1] < slots[child]) child++;
      if (slots[child] >= last) break;
      slots[index] = slots[child];
      index = child;
    }
    slots[index] = last;
  }

  function reopenPhotoshopSlots(folder) {
    var groups = folder.parent.groups;
    var slots = groups.suffixes["$" + folder.name];
    if (slots && slots.next > 1) pushAvailableSlot(slots.available, 1);
    var match = /^([\s\S]*) \(([1-9]\d*)\)$/.exec(folder.name);
    if (!match) return;
    var suffix = Number(match[2]);
    slots = groups.suffixes["$" + match[1]];
    if (slots && suffix >= 2 && suffix < slots.next) pushAvailableSlot(slots.available, suffix);
  }

  function photoshopSlotName(name, suffix) {
    return suffix === 1 ? name : name + " (" + suffix + ")";
  }

  function findPhotoshopSlot(run, parent, name) {
    var slots = parent.groups.suffixes["$" + name];
    if (!slots) slots = parent.groups.suffixes["$" + name] = {next: 1, available: []};
    // Scan occupied suffixes once, while allowing previously occupied folders to empty during sorting.
    while (slots.available.length) {
      var reopenedName = photoshopSlotName(name, slots.available[0]);
      var reopened = findChildFolder(run, parent, reopenedName);
      if (reopened && reopened.photoshop && reopened.photoshop.size === 0) return reopened;
      discardAvailableSlot(slots.available);
    }
    while (true) {
      var slotName = photoshopSlotName(name, slots.next);
      var folder = findChildFolder(run, parent, slotName);
      if (!folder) {
        folder = addFolder(run, parent, slotName);
        indexPhotoshopFolder(run, folder, parent.groups.sources);
        return folder;
      }
      if (folder.photoshop && folder.photoshop.size === 0) return folder;
      slots.next++;
    }
  }

  function getPhotoshopFolder(run, parent, source) {
    if (!parent.groups) {
      parent.groups = { selected: {}, sources: {}, suffixes: {} };
      for (var i = 0; i < parent.children.length; i++) {
        var child = parent.children[i];
        // A folder containing another folder cannot become a standalone PSD group before cleanup.
        if (!child.reserved && !child.children.length) indexPhotoshopFolder(run, child, parent.groups.sources);
      }
    }
    var groups = parent.groups;
    if (groups.selected[source.key]) return groups.selected[source.key];

    var folder = null;
    var candidates = groups.sources[source.key] || [];
    // Preserve the earliest matching folder, including mixed folders that became eligible after a move.
    for (var j = 0; j < candidates.length; j++) {
      var candidate = candidates[j];
      if (candidate.photoshop.sourceKey !== source.key || candidate === folder) continue;
      if (folder) readChildOrder(run, parent);
      if (!folder || candidate.order < folder.order) folder = candidate;
    }
    if (!folder) folder = findPhotoshopSlot(run, parent, source.name);
    groups.selected[source.key] = folder;
    return folder;
  }

  // 预建「扩展名 → 目标文件夹路径」查表，分类时 O(1) 命中，避免逐规则遍历。
  // 同名扩展名以首个匹配规则为准。
  function buildExtensionMap(scheme) {
    var map = {};
    for (var i = 0; i < scheme.rules.length; i++) {
      var extensions = scheme.rules[i].extensions || [];
      for (var j = 0; j < extensions.length; j++) {
        var ext = String(extensions[j]).toUpperCase();
        if (ext && !map.hasOwnProperty(ext)) {
          map[ext] = scheme.rules[i].path;
        }
      }
    }
    return map;
  }

  function moveToFolder(run, item, folder, folderPath, source) {
    var previous = item.parentFolder;
    if (previous === folder.item) {
      run.summary.skipped++;
    } else {
      item.parentFolder = folder.item;
      run.summary.moved++;
      if (previous && previous !== run.root.item && run.indexedExistingPhotoshopFolders) {
        // Root is never a PSD group. Imported assets often share the same previous folder.
        if (previous !== run.lastMoveParent) {
          run.lastMoveParentRecord = run.folders["$" + previous.id];
          run.lastMoveParent = previous;
        }
        var previousFolder = run.lastMoveParentRecord;
        if (previousFolder && previousFolder.photoshop) {
          var previousSource = source;
          if (typeof previousSource === "undefined") {
            var file = getFootageFile(item);
            previousSource = getPhotoshopSource(run, file, getFileExtension(file));
          }
          changePhotoshopCount(previousFolder.photoshop, previousSource, -1);
          indexPhotoshopSource(previousFolder);
          if (previousFolder.photoshop.size === 0) reopenPhotoshopSlots(previousFolder);
        }
      }
      if (folder.photoshop) {
        if (folder.original) {
          changePhotoshopCount(folder.photoshop, source, 1);
          indexPhotoshopSource(folder);
        } else {
          folder.photoshop.size = 1;
        }
      }
    }
    folder.hasAssignedItem = true;
    if (folderPath) incrementFolder(run, folderPath);
  }

  // ===== 忽略主合成（全局设置） =====
  // 解析名称名单：支持字符串（逗号/空格/换行/中文逗号/分号分隔）或数组，去空白、去空项。
  function parseIgnoreNames(raw) {
    if (!raw) return [];
    var arr = (typeof raw === "string") ? raw.split(/[\s,，;；]+/) : raw;
    var out = [];
    for (var i = 0; i < arr.length; i++) {
      var n = String(arr[i]).replace(/^\s+|\s+$/g, "").toLowerCase();
      if (n) out.push(n);
    }
    return out;
  }

  function getEffectiveIgnoreConfig(scheme) {
    return { enabled: scheme.ignoreMainComp === true, names: parseIgnoreNames(scheme.ignoreMainCompNames), fuzzy: scheme.ignoreMainCompFuzzy === true };
  }

  // fuzzy=true 时为“包含式”部分匹配（名称含名单任一项即命中，仍忽略大小写）；
  // fuzzy=false 时为精确匹配（不区分大小写）。
  function nameMatchesIgnore(itemName, names, fuzzy) {
    if (!names || !names.length) return false;
    var target = String(itemName || "").toLowerCase();
    for (var i = 0; i < names.length; i++) {
      if (fuzzy) {
        if (target.indexOf(names[i]) !== -1) return true;
      } else {
        if (target === names[i]) return true;
      }
    }
    return false;
  }

  function classifyItem(run, item) {
    try {
      var ignore = run.ignore;
      if (item instanceof CompItem) {
        // 忽略主合成：命中名称名单的合成留在工程根目录，不进入 Comp 文件夹。
        if (ignore.enabled && nameMatchesIgnore(item.name, ignore.names, ignore.fuzzy)) {
          moveToFolder(run, item, run.root);
          run.summary.ignoredMainComp++;
          return;
        }
        moveToFolder(run, item, run.targets["$" + run.compPath], run.compPath);
        return;
      }

      if (item.mainSource instanceof SolidSource) {
        moveToFolder(run, item, run.targets["$" + run.solidPath], run.solidPath);
        return;
      }

      var file = getFootageFile(item);
      var ext = getFileExtension(file);
      var targetPath = run.extensions[ext] || run.fallbackPath;
      var folder = run.targets["$" + targetPath];
      var source = getPhotoshopSource(run, file, ext);
      if (source) {
        folder = getPhotoshopFolder(run, folder, source);
        targetPath += "/" + folder.name;
      }
      moveToFolder(run, item, folder, targetPath, source);
    } catch (e) {
      run.summary.errors++;
      run.summary.messages.push("Classify failed: " + item.name + " / " + e.toString());
    }
  }

  function findRuleByItemType(scheme, itemType) {
    for (var i = 0; i < scheme.rules.length; i++) {
      var itemTypes = scheme.rules[i].itemTypes || [];
      for (var j = 0; j < itemTypes.length; j++) {
        if (itemTypes[j] === itemType) return scheme.rules[i];
      }
    }
    return null;
  }

  function purgeEmptyFolders(run, progress) {
    var pending = [run.root], folders = [];
    while (pending.length) {
      var folder = pending.pop();
      folders.push(folder);
      for (var i = folder.children.length - 1; i >= 0; i--) pending.push(folder.children[i]);
    }
    // Filter to folders and visit descendants before their parents in reverse sibling order.
    for (var k = folders.length - 1; k > 0; k--) {
      folder = folders[k];
      if (folder.hasAssignedItem || folder.item.numItems > 0) {
        folder.parent.hasAssignedItem = true;
      } else {
        try {
          folder.item.remove();
          run.summary.removedEmptyFolders++;
        } catch (e) {
          run.summary.errors++;
          run.summary.messages.push("Remove empty folder failed: " + folder.name + " / " + e.toString());
        }
      }
      if (progress && folder.original) progress.advance();
    }
  }

  function normalizeScheme(scheme) {
    if (!scheme || !scheme.rules || !(scheme.rules instanceof Array)) {
      throw new Error("整理方案缺少规则，请重新加载方案。");
    }

    var normalized = {
      id: scheme.id || "custom",
      name: scheme.name || "整理方案",
      builtin: scheme.builtin === true,
      fallbackPath: normalizePath(scheme.fallbackPath || "Footage"),
      ignoreMainComp: scheme.ignoreMainComp === true,
      ignoreMainCompNames: scheme.ignoreMainCompNames || "",
      ignoreMainCompFuzzy: scheme.ignoreMainCompFuzzy === true,
      rules: []
    };

    for (var i = 0; i < scheme.rules.length; i++) {
      var rule = scheme.rules[i];
      var path = normalizePath(rule.path || rule.name || "");
      if (!path) throw new Error("整理规则缺少文件夹路径。");
      normalized.rules.push({
        path: path,
        itemTypes: rule.itemTypes || [],
        extensions: normalizeExtensions(rule.extensions || [])
      });
    }

    if (!normalized.fallbackPath) normalized.fallbackPath = "Footage";
    return normalized;
  }

  function normalizeExtensions(extensions) {
    var result = [];
    for (var i = 0; i < extensions.length; i++) {
      var ext = String(extensions[i] || "").replace(/^\s+|\s+$/g, "").replace(/^\./, "").toUpperCase();
      if (ext) result.push(ext);
    }
    return result;
  }

  function collectTargetPaths(scheme) {
    var paths = {};
    for (var i = 0; i < scheme.rules.length; i++) {
      paths["$" + scheme.rules[i].path] = true;
    }
    paths["$" + scheme.fallbackPath] = true;
    return paths;
  }

  function openProgress(id, total) {
    if (typeof id !== "string" || !/^organize-[0-9]{1,16}-[0-9]{1,10}$/.test(id)) return null;
    var file;
    try {
      file = new File(Folder.temp.fullName + "/aelt-" + id + ".svg");
      if (file.exists) return null;
      file.encoding = "UTF-8";
    } catch (e) { return null; }

    var done = 0;
    var written = -1;
    var lastUpdate = 0;
    var created = false;
    var writable = true;
    function publish(percent) {
      if (!writable || percent === written) return;
      var now = new Date().getTime();
      if (lastUpdate && now - lastUpdate < 150) return;
      lastUpdate = now;
      try {
        if (!file.open("w")) {
          writable = created;
          return;
        }
        created = true;
        // The panel reads the percentage from the SVG's intrinsic width while AE is busy.
        var saved;
        try {
          saved = file.write('<svg xmlns="http://www.w3.org/2000/svg" width="' + (percent + 1) + '" height="1"/>');
        } finally {
          if (file.close() && saved) written = percent;
        }
      } catch (e) { writable = created; }
    }
    function advance() { publish(Math.min(99, Math.floor(++done * 100 / total))); }
    publish(0);
    return {
      advance: advance,
      close: function () {
        if (!created) return;
        try { file.remove(); } catch (e) {}
      }
    };
  }

  function organizeProjectWithScheme(scheme, progressId) {
    if (organizing) throw new Error("Project organization is already in progress.");
    var summary = createSummary();
    scheme = normalizeScheme(scheme);
    summary.scheme = scheme.name;
    var project = app.project;
    if (!project) {
      summary.ok = false;
      summary.messages.push("No AE project is open.");
      return summary;
    }

    var progress = null;
    app.beginUndoGroup("AE Local Toolkit - Organize Project");
    organizing = true;
    try {
      var itemCount = project.numItems;
      progress = openProgress(progressId, itemCount);
      organizeItems(project, itemCount, scheme, summary, progress);
    } catch (e) {
      summary.ok = false;
      summary.errors++;
      summary.messages.push(e.toString());
    } finally {
      try { app.endUndoGroup(); } finally {
        if (progress) progress.close();
        organizing = false;
      }
    }
    summary.ok = summary.ok && summary.errors === 0;
    return summary;
  }

  function organizeItems(project, itemCount, scheme, summary, progress) {
    var compRule = findRuleByItemType(scheme, "CompItem");
    var solidRule = findRuleByItemType(scheme, "SolidSource");
    var run = {
      summary: summary,
      folders: {},
      targets: {},
      folderCounts: {},
      extensions: buildExtensionMap(scheme),
      ignore: getEffectiveIgnoreConfig(scheme),
      compPath: compRule ? compRule.path : "Comp",
      solidPath: solidRule ? solidRule.path : "Solids",
      fallbackPath: scheme.fallbackPath,
      windows: typeof $ !== "undefined" && /windows/i.test($.os)
    };
    run.root = folderRecord(run, project.rootFolder);
    run.root.original = true;
    var items = [];
    for (var i = 1; i <= itemCount; i++) {
      var item = project.item(i);
      if (item instanceof FolderItem) {
        var folder = folderRecord(run, item);
        folder.original = true;
        indexChildFolder(folderRecord(run, item.parentFolder), folder);
      } else {
        items.push(item);
      }
    }

    var paths = collectTargetPaths(scheme);
    paths["$" + run.compPath] = true;
    paths["$" + run.solidPath] = true;
    for (var path in paths) {
      if (Object.prototype.hasOwnProperty.call(paths, path)) {
        run.targets[path] = getOrCreateFolderPath(run, path.slice(1));
      }
    }
    for (var j = 0; j < items.length; j++) {
      classifyItem(run, items[j]);
      if (progress) progress.advance();
    }
    purgeEmptyFolders(run, progress);
  }

  return {
    organizeProjectWithScheme: organizeProjectWithScheme
  };
})();
