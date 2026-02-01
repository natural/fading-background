var __defProp = Object.defineProperty;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __moduleCache = /* @__PURE__ */ new WeakMap;
var __toCommonJS = (from) => {
  var entry = __moduleCache.get(from), desc;
  if (entry)
    return entry;
  entry = __defProp({}, "__esModule", { value: true });
  if (from && typeof from === "object" || typeof from === "function")
    __getOwnPropNames(from).map((key) => !__hasOwnProp.call(entry, key) && __defProp(entry, key, {
      get: () => from[key],
      enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable
    }));
  __moduleCache.set(from, entry);
  return entry;
};
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, {
      get: all[name],
      enumerable: true,
      configurable: true,
      set: (newValue) => all[name] = () => newValue
    });
};

// main.ts
var exports_main = {};
__export(exports_main, {
  default: () => FadingBackgroundPlugin
});
module.exports = __toCommonJS(exports_main);
var import_obsidian = require("obsidian");
var DEFAULT_SETTINGS = {
  version: 1,
  imageSettings: []
};
var CSS_ID_BASE = "fading-background-styles";
var CSS_ID_PANEL_PREFIX = "fading-bg-panel-";

class CSSManager {
  static baseStyleEl = null;
  static addBaseStyles() {
    if (this.baseStyleEl)
      return;
    this.baseStyleEl = document.createElement("style");
    this.baseStyleEl.id = CSS_ID_BASE;
    this.baseStyleEl.textContent = this.getBaseCSS();
    document.head.appendChild(this.baseStyleEl);
  }
  static removeBaseStyles() {
    this.baseStyleEl?.remove();
    this.baseStyleEl = null;
  }
  static updatePanelStyle(panelId, dataUrl, leafId) {
    const panelStyleId = `${CSS_ID_PANEL_PREFIX}${panelId}`;
    let panelStyleEl = document.getElementById(panelStyleId);
    if (!panelStyleEl) {
      panelStyleEl = document.createElement("style");
      panelStyleEl.id = panelStyleId;
      document.head.appendChild(panelStyleEl);
    }
    panelStyleEl.textContent = this.getPanelCSS(leafId, dataUrl);
  }
  static removeAllPanelStyles() {
    const panelStyles = document.querySelectorAll(`[id^="${CSS_ID_PANEL_PREFIX}"]`);
    panelStyles.forEach((style) => style.remove());
  }
  static getBaseCSS() {
    return `
      .workspace-leaf-content[data-type="markdown"] .cm-editor,
      .workspace-leaf-content[data-type="markdown"] .markdown-source-view,
      .workspace-leaf-content[data-type="markdown"] .markdown-preview-view {
        position: relative;
      }

      .workspace-leaf-content[data-type="markdown"] .cm-editor::before,
      .workspace-leaf-content[data-type="markdown"] .markdown-source-view::before,
      .workspace-leaf-content[data-type="markdown"] .markdown-preview-view::before {
        content: '';
        position: absolute;
        top: 0;
        left: 0;
        right: 0;
        height: 300px;
        background-size: cover;
        background-position: center top;
        background-repeat: no-repeat;
        pointer-events: none;
        z-index: 0;
        opacity: 0.3;
        mask-image: linear-gradient(to bottom, rgba(0,0,0,1) 0%, rgba(0,0,0,0) 100%);
        -webkit-mask-image: linear-gradient(to bottom, rgba(0,0,0,1) 0%, rgba(0,0,0,0) 100%);
      }

      .cm-scroller,
      .cm-content,
      .markdown-preview-sizer {
        position: relative;
        z-index: 1;
      }
    `;
  }
  static getPanelCSS(leafId, dataUrl) {
    const selector = `.workspace-leaf[data-leaf-id="${leafId}"]`;
    return `
      ${selector} .cm-editor::before,
      ${selector} .markdown-source-view::before,
      ${selector} .markdown-preview-view::before {
        background-image: url('${dataUrl}');
      }
    `;
  }
}

class FadingBackgroundPlugin extends import_obsidian.Plugin {
  settings;
  async onload() {
    console.log("Loading Fading Background Plugin");
    await this.loadSettings();
    this.addSettingTab(new FadingBackgroundSettingTab(this.app, this));
    CSSManager.addBaseStyles();
    this.app.workspace.onLayoutReady(() => {
      this.applyStylesToAllPanels();
    });
    this.registerEvent(this.app.workspace.on("layout-change", import_obsidian.debounce(() => this.applyStylesToAllPanels(), 300)));
    this.registerEvent(this.app.workspace.on("active-leaf-change", import_obsidian.debounce((leaf) => {
      if (leaf)
        this.applyStylesToLeaf(leaf);
    }, 300)));
  }
  async loadSettings() {
    const loadedData = await this.loadData();
    this.settings = Object.assign({}, DEFAULT_SETTINGS, loadedData);
  }
  async saveSettings() {
    await this.saveData(this.settings);
    this.applyStylesToAllPanels();
  }
  async applyStylesToAllPanels() {
    const leaves = this.app.workspace.getLeavesOfType("markdown");
    leaves.forEach((leaf) => this.applyStylesToLeaf(leaf));
  }
  async applyStylesToLeaf(leaf) {
    const viewState = leaf.getViewState();
    if (viewState.type !== "markdown")
      return;
    const filePath = viewState.state?.file;
    if (!filePath)
      return;
    const imageSettings = this.settings.imageSettings;
    let imageToApply;
    for (const setting of imageSettings) {
      if (setting.pathRegex) {
        try {
          const regex = new RegExp(setting.pathRegex);
          if (regex.test(filePath)) {
            imageToApply = setting;
            break;
          }
        } catch (e) {
          console.warn(`Fading Background: Invalid regex "${setting.pathRegex}"`, e);
        }
      }
    }
    if (!imageToApply) {
      const leaves = this.app.workspace.getLeavesOfType("markdown");
      const leafIndex = leaves.findIndex((l) => l === leaf);
      if (leafIndex !== -1 && leafIndex < imageSettings.length) {
        imageToApply = imageSettings[leafIndex];
      }
    }
    if (!imageToApply)
      return;
    try {
      const dataUrl = await this.getImageDataUrl(imageToApply.imagePath);
      if (!dataUrl)
        return;
      const leafId = leaf.id;
      if (!leafId)
        return;
      leaf.containerEl.setAttribute("data-leaf-id", leafId);
      CSSManager.updatePanelStyle(leafId, dataUrl, leafId);
    } catch (error) {
      console.error(`Failed to load background image: ${imageToApply.imagePath}`, error);
    }
  }
  async getImageDataUrl(imagePath) {
    if (!imagePath)
      return null;
    try {
      const file = this.app.vault.getAbstractFileByPath(imagePath);
      if (!(file instanceof import_obsidian.TFile)) {
        console.warn(`Fading Background: Image not found at path: ${imagePath}`);
        return null;
      }
      const imageData = await this.app.vault.readBinary(file);
      const base64 = this.arrayBufferToBase64(imageData);
      const mimeType = this.getMimeType(imagePath);
      return `data:${mimeType};base64,${base64}`;
    } catch (error) {
      console.error(`Fading Background: Error reading image file ${imagePath}`, error);
      return null;
    }
  }
  arrayBufferToBase64(buffer) {
    let binary = "";
    const bytes = new Uint8Array(buffer);
    const len = bytes.byteLength;
    for (let i = 0;i < len; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return window.btoa(binary);
  }
  getMimeType(filename) {
    const ext = filename.split(".").pop()?.toLowerCase() ?? "";
    const mimeTypes = {
      jpg: "image/jpeg",
      jpeg: "image/jpeg",
      png: "image/png",
      gif: "image/gif",
      webp: "image/webp",
      svg: "image/svg+xml"
    };
    return mimeTypes[ext] || "application/octet-stream";
  }
  onunload() {
    console.log("Unloading Fading Background Plugin");
    CSSManager.removeBaseStyles();
    CSSManager.removeAllPanelStyles();
    const leaves = this.app.workspace.getLeavesOfType("markdown");
    leaves.forEach((item) => item.containerEl.removeAttribute("data-leaf-id"));
  }
}

class FadingBackgroundSettingTab extends import_obsidian.PluginSettingTab {
  plugin;
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }
  display() {
    const { containerEl } = this;
    containerEl.empty();
    containerEl.createEl("h2", { text: "Fading Background Settings" });
    const settingsContainer = containerEl.createDiv();
    this.plugin.settings.imageSettings.forEach((setting, index) => {
      const settingGroup = settingsContainer.createDiv({
        cls: "fading-background-setting-group"
      });
      const itemContainer = settingGroup.createDiv({
        cls: "fading-background-setting-item"
      });
      const previewEl = itemContainer.createEl("img", {
        cls: "fading-background-preview"
      });
      previewEl.style.display = "none";
      const updatePreview = (url) => {
        if (url) {
          previewEl.src = url;
          previewEl.style.display = "block";
        } else {
          previewEl.style.display = "none";
        }
      };
      this.plugin.getImageDataUrl(setting.imagePath).then(updatePreview);
      const controlsContainer = itemContainer.createDiv({
        cls: "fading-background-controls"
      });
      new import_obsidian.Setting(controlsContainer).setName("Image Path").setDesc("Path to the background image file.").addText((text) => {
        new FileSuggest(this.app, text.inputEl);
        text.setPlaceholder("path/to/image.jpg").setValue(setting.imagePath).onChange(async (value) => {
          this.plugin.settings.imageSettings[index].imagePath = value;
          await this.plugin.saveSettings();
          this.plugin.getImageDataUrl(value).then(updatePreview);
        });
      });
      new import_obsidian.Setting(controlsContainer).setName("File Path Regex").setDesc("Apply this image if the note's file path matches this regex.").addText((text) => {
        text.setPlaceholder("journal/.*").setValue(setting.pathRegex).onChange(async (value) => {
          this.plugin.settings.imageSettings[index].pathRegex = value;
          await this.plugin.saveSettings();
        });
      });
      const buttonsContainer = itemContainer.createDiv({
        cls: "fading-background-buttons"
      });
      new import_obsidian.Setting(buttonsContainer).addExtraButton((button) => {
        button.setIcon("arrow-up").setTooltip("Move up").onClick(async () => {
          if (index > 0) {
            const [item] = this.plugin.settings.imageSettings.splice(index, 1);
            this.plugin.settings.imageSettings.splice(index - 1, 0, item);
            await this.plugin.saveSettings();
            this.display();
          }
        });
      }).addExtraButton((button) => {
        button.setIcon("arrow-down").setTooltip("Move down").onClick(async () => {
          if (index < this.plugin.settings.imageSettings.length - 1) {
            const [item] = this.plugin.settings.imageSettings.splice(index, 1);
            this.plugin.settings.imageSettings.splice(index + 1, 0, item);
            await this.plugin.saveSettings();
            this.display();
          }
        });
      }).addExtraButton((button) => {
        button.setIcon("trash").setTooltip("Remove image").onClick(async () => {
          this.plugin.settings.imageSettings.splice(index, 1);
          await this.plugin.saveSettings();
          this.display();
        });
      });
    });
    new import_obsidian.Setting(containerEl).addButton((button) => {
      button.setButtonText("Add New Background Image").setCta().onClick(async () => {
        this.plugin.settings.imageSettings.push({
          imagePath: "",
          pathRegex: ""
        });
        await this.plugin.saveSettings();
        this.display();
      });
    });
    this.containerEl.doc.head.appendChild(createEl("style", {
      text: `
        .fading-background-setting-group { border: 1px solid var(--background-modifier-border); border-radius: 5px; padding: 15px; margin-bottom: 15px; }
        .fading-background-setting-item { display: flex; align-items: flex-start; gap: 15px; }
        .fading-background-preview { width: 60px; height: 60px; object-fit: cover; border-radius: 5px; margin-top: 5px; }
        .fading-background-controls { flex-grow: 1; }
        .fading-background-buttons .setting-item { border: none; padding: 0; }
        .fading-background-buttons .setting-item-control { display: flex; justify-content: flex-start; }
        .fading-background-controls .setting-item-info { display: block; width: 100%; }
        .fading-background-controls .setting-item-description { padding-bottom: var(--size-4-4); }
      `
    }));
  }
}

class FileSuggest extends import_obsidian.AbstractInputSuggest {
  inputEl;
  constructor(app, inputEl) {
    super(app, inputEl);
    this.inputEl = inputEl;
  }
  getSuggestions(inputStr) {
    const lowerCaseInputStr = inputStr.toLowerCase();
    const files = this.app.vault.getFiles();
    return files.filter((file) => {
      const isImage = ["jpg", "jpeg", "png", "gif", "webp", "svg"].includes(file.extension.toLowerCase());
      const matchesPath = file.path.toLowerCase().includes(lowerCaseInputStr);
      return isImage && matchesPath;
    });
  }
  renderSuggestion(file, el) {
    el.setText(file.path);
  }
  selectSuggestion(file) {
    this.inputEl.value = file.path;
    this.inputEl.trigger("input");
    this.close();
  }
}
