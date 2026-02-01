import {
  App,
  debounce,
  Plugin,
  PluginSettingTab,
  Setting,
  TFile,
  AbstractInputSuggest,
  WorkspaceLeaf,
} from "obsidian";

interface BackgroundImageSetting {
  imagePath: string;
  pathRegex: string;
}

interface FadingBackgroundSettings {
  version: number;
  imageSettings: BackgroundImageSetting[];
}

const DEFAULT_SETTINGS: FadingBackgroundSettings = {
  version: 1,
  imageSettings: [],
};

const CSS_ID_BASE = "fading-background-styles";
const CSS_ID_PANEL_PREFIX = "fading-bg-panel-";

class CSSManager {
  private static baseStyleEl: HTMLStyleElement | null = null;

  public static addBaseStyles() {
    if (this.baseStyleEl) return;

    this.baseStyleEl = document.createElement("style");
    this.baseStyleEl.id = CSS_ID_BASE;
    this.baseStyleEl.textContent = this.getBaseCSS();
    document.head.appendChild(this.baseStyleEl);
  }

  public static removeBaseStyles() {
    this.baseStyleEl?.remove();
    this.baseStyleEl = null;
  }

  public static updatePanelStyle(
    panelId: string,
    dataUrl: string,
    leafId: string
  ) {
    const panelStyleId = `${CSS_ID_PANEL_PREFIX}${panelId}`;
    let panelStyleEl = document.getElementById(
      panelStyleId
    ) as HTMLStyleElement;

    if (!panelStyleEl) {
      panelStyleEl = document.createElement("style");
      panelStyleEl.id = panelStyleId;
      document.head.appendChild(panelStyleEl);
    }

    panelStyleEl.textContent = this.getPanelCSS(leafId, dataUrl);
  }

  public static removeAllPanelStyles() {
    const panelStyles = document.querySelectorAll(
      `[id^="${CSS_ID_PANEL_PREFIX}"]`
    );
    panelStyles.forEach((style) => style.remove());
  }

  private static getBaseCSS(): string {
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

  private static getPanelCSS(leafId: string, dataUrl: string): string {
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

export default class FadingBackgroundPlugin extends Plugin {
  settings!: FadingBackgroundSettings;

  override async onload() {
    console.log("Loading Fading Background Plugin");

    await this.loadSettings();
    this.addSettingTab(new FadingBackgroundSettingTab(this.app, this));

    CSSManager.addBaseStyles();

    this.app.workspace.onLayoutReady(() => {
      this.applyStylesToAllPanels();
    });

    this.registerEvent(
      this.app.workspace.on(
        "layout-change",
        debounce(() => this.applyStylesToAllPanels(), 300)
      )
    );
    this.registerEvent(
      this.app.workspace.on(
        "active-leaf-change",
        debounce((leaf) => {
          if (leaf) this.applyStylesToLeaf(leaf);
        }, 300)
      )
    );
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

  async applyStylesToLeaf(leaf: WorkspaceLeaf) {
    const viewState = leaf.getViewState();
    if (viewState.type !== "markdown") return;

    const filePath = viewState.state?.file;
    if (!filePath) return;

    const imageSettings = this.settings.imageSettings;
    let imageToApply: BackgroundImageSetting | undefined;

    for (const setting of imageSettings) {
      if (setting.pathRegex) {
        try {
          const regex = new RegExp(setting.pathRegex);
          // @ts-ignore
          if (regex.test(filePath)) {
            imageToApply = setting;
            break;
          }
        } catch (e) {
          console.warn(
            `Fading Background: Invalid regex "${setting.pathRegex}"`,
            e
          );
        }
      }
    }

    // Fallback to order if no regex matches
    if (!imageToApply) {
      const leaves = this.app.workspace.getLeavesOfType("markdown");
      const leafIndex = leaves.findIndex((l) => l === leaf);
      if (leafIndex !== -1 && leafIndex < imageSettings.length) {
        imageToApply = imageSettings[leafIndex];
      }
    }

    if (!imageToApply) return;

    try {
      const dataUrl = await this.getImageDataUrl(imageToApply.imagePath);
      if (!dataUrl) return;
      // @ts-ignore
      const leafId = leaf.id;
      if (!leafId) return;
      // @ts-ignore
      leaf.containerEl.setAttribute("data-leaf-id", leafId);
      CSSManager.updatePanelStyle(leafId, dataUrl, leafId);
    } catch (error) {
      console.error(
        `Failed to load background image: ${imageToApply.imagePath}`,
        error
      );
    }
  }

  async getImageDataUrl(imagePath: string): Promise<string | null> {
    if (!imagePath) return null;
    try {
      const file = this.app.vault.getAbstractFileByPath(imagePath);
      if (!(file instanceof TFile)) {
        console.warn(
          `Fading Background: Image not found at path: ${imagePath}`
        );
        return null;
      }

      const imageData = await this.app.vault.readBinary(file);
      const base64 = this.arrayBufferToBase64(imageData);
      const mimeType = this.getMimeType(imagePath);
      return `data:${mimeType};base64,${base64}`;
    } catch (error) {
      console.error(
        `Fading Background: Error reading image file ${imagePath}`,
        error
      );
      return null;
    }
  }

  arrayBufferToBase64(buffer: ArrayBuffer): string {
    let binary = "";
    const bytes = new Uint8Array(buffer);
    const len = bytes.byteLength;
    for (let i = 0; i < len; i++) {
      //@ts-ignore
      binary += String.fromCharCode(bytes[i]);
    }
    return window.btoa(binary);
  }

  getMimeType(filename: string): string {
    const ext = filename.split(".").pop()?.toLowerCase() ?? "";
    const mimeTypes: { [key: string]: string } = {
      jpg: "image/jpeg",
      jpeg: "image/jpeg",
      png: "image/png",
      gif: "image/gif",
      webp: "image/webp",
      svg: "image/svg+xml",
    };
    return mimeTypes[ext] || "application/octet-stream";
  }

  override onunload() {
    console.log("Unloading Fading Background Plugin");
    CSSManager.removeBaseStyles();
    CSSManager.removeAllPanelStyles();

    const leaves = this.app.workspace.getLeavesOfType("markdown");
    // @ts-ignore
    leaves.forEach((item) => item.containerEl.removeAttribute("data-leaf-id"));
  }
}

class FadingBackgroundSettingTab extends PluginSettingTab {
  plugin: FadingBackgroundPlugin;

  constructor(app: App, plugin: FadingBackgroundPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display(): void {
    const { containerEl } = this;

    containerEl.empty();
    containerEl.createEl("h2", { text: "Fading Background Settings" });

    const settingsContainer = containerEl.createDiv();

    this.plugin.settings.imageSettings.forEach((setting, index) => {
      const settingGroup = settingsContainer.createDiv({
        cls: "fading-background-setting-group",
      });

      const itemContainer = settingGroup.createDiv({
        cls: "fading-background-setting-item",
      });

      const previewEl = itemContainer.createEl("img", {
        cls: "fading-background-preview",
      });
      previewEl.style.display = "none";

      const updatePreview = (url: string | null) => {
        if (url) {
          previewEl.src = url;
          previewEl.style.display = "block";
        } else {
          previewEl.style.display = "none";
        }
      };

      this.plugin.getImageDataUrl(setting.imagePath).then(updatePreview);

      const controlsContainer = itemContainer.createDiv({
        cls: "fading-background-controls",
      });

      new Setting(controlsContainer)
        .setName("Image Path")
        .setDesc("Path to the background image file.")
        .addText((text) => {
          new FileSuggest(this.app, text.inputEl);
          text
            .setPlaceholder("path/to/image.jpg")
            .setValue(setting.imagePath)
            .onChange(async (value) => {
              // @ts-ignore
              this.plugin.settings.imageSettings[index].imagePath = value;
              await this.plugin.saveSettings();
              this.plugin.getImageDataUrl(value).then(updatePreview);
            });
        });

      new Setting(controlsContainer)
        .setName("File Path Regex")
        .setDesc("Apply this image if the note's file path matches this regex.")
        .addText((text) => {
          text
            .setPlaceholder("journal/.*")
            .setValue(setting.pathRegex)
            .onChange(async (value) => {
              // @ts-ignore
              this.plugin.settings.imageSettings[index].pathRegex = value;
              await this.plugin.saveSettings();
            });
        });

      const buttonsContainer = itemContainer.createDiv({
        cls: "fading-background-buttons",
      });

      new Setting(buttonsContainer)
        .addExtraButton((button) => {
          button
            .setIcon("arrow-up")
            .setTooltip("Move up")
            .onClick(async () => {
              if (index > 0) {
                const [item] = this.plugin.settings.imageSettings.splice(
                  index,
                  1
                );
                // @ts-ignore
                this.plugin.settings.imageSettings.splice(index - 1, 0, item);
                await this.plugin.saveSettings();
                this.display();
              }
            });
        })
        .addExtraButton((button) => {
          button
            .setIcon("arrow-down")
            .setTooltip("Move down")
            .onClick(async () => {
              if (index < this.plugin.settings.imageSettings.length - 1) {
                const [item] = this.plugin.settings.imageSettings.splice(
                  index,
                  1
                );
                // @ts-ignore
                this.plugin.settings.imageSettings.splice(index + 1, 0, item);
                await this.plugin.saveSettings();
                this.display();
              }
            });
        })
        .addExtraButton((button) => {
          button
            .setIcon("trash")
            .setTooltip("Remove image")
            .onClick(async () => {
              this.plugin.settings.imageSettings.splice(index, 1);
              await this.plugin.saveSettings();
              this.display();
            });
        });
    });

    new Setting(containerEl).addButton((button) => {
      button
        .setButtonText("Add New Background Image")
        .setCta()
        .onClick(async () => {
          this.plugin.settings.imageSettings.push({
            imagePath: "",
            pathRegex: "",
          });
          await this.plugin.saveSettings();
          this.display();
        });
    });

    // Add styles for the settings tab UI
    this.containerEl.doc.head.appendChild(
      createEl("style", {
        text: `
        .fading-background-setting-group { border: 1px solid var(--background-modifier-border); border-radius: 5px; padding: 15px; margin-bottom: 15px; }
        .fading-background-setting-item { display: flex; align-items: flex-start; gap: 15px; }
        .fading-background-preview { width: 60px; height: 60px; object-fit: cover; border-radius: 5px; margin-top: 5px; }
        .fading-background-controls { flex-grow: 1; }
        .fading-background-buttons .setting-item { border: none; padding: 0; }
        .fading-background-buttons .setting-item-control { display: flex; justify-content: flex-start; }
        .fading-background-controls .setting-item-info { display: block; width: 100%; }
        .fading-background-controls .setting-item-description { padding-bottom: var(--size-4-4); }
      `,
      })
    );
  }
}

class FileSuggest extends AbstractInputSuggest<TFile> {
  private inputEl: HTMLInputElement;

  constructor(app: App, inputEl: HTMLInputElement) {
    super(app, inputEl);
    this.inputEl = inputEl;
  }

  getSuggestions(inputStr: string): TFile[] {
    const lowerCaseInputStr = inputStr.toLowerCase();
    const files = this.app.vault.getFiles();

    return files.filter((file) => {
      const isImage = ["jpg", "jpeg", "png", "gif", "webp", "svg"].includes(
        file.extension.toLowerCase()
      );
      const matchesPath = file.path.toLowerCase().includes(lowerCaseInputStr);
      return isImage && matchesPath;
    });
  }

  renderSuggestion(file: TFile, el: HTMLElement): void {
    el.setText(file.path);
  }

  override selectSuggestion(file: TFile): void {
    this.inputEl.value = file.path;
    this.inputEl.trigger("input");
    this.close();
  }
}
