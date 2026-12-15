"""Compile the offline Component Designer page with the local Gramlot grammars."""
import json
import sys
from pathlib import Path
from gramlot import GramlotBuilder

ROOT = Path(__file__).resolve().parent / "core"


def table(pane, store, columns, *, wrap=False, **attrs):
    grid = pane.grid(storepath=store, rowMode="attributes", selectionMode="single",
                     flex=1, min_height=0, **attrs)
    struct = grid.struct()
    for field, title, size in columns:
        struct.column(field, name=title, width=size, **({"white_space": "normal"} if wrap else {}))


def main(root):
    page = root.div(datapath="studio", class_="studio", display="flex", flex_direction="column",
                    height="100dvh", overflow="hidden")
    head = page.header(class_="mast")
    head.strong("Gramlot Studio")
    head.span("Component Designer", class_="product")
    head.span("^.summary", class_="summary")
    tabs = page.tabContainer(selectedPage="^.page", default_selectedPage="inspect", flex=1, min_height=0,
                             tabMode="underline")
    inspect = tabs.contentPane(title="Inspect", pageName="inspect", height="100%").div(
        class_="workspace", display="flex", height="100%")
    side = inspect.contentPane(class_="rail", display="flex", flex_direction="column")
    side.textbox(value="^.search", live=True, placeholder="Find a component", aria_label="Find a component",
                 width="100%")
    side.tree(storepath=".library", labelAttribute="caption", searchText="^.search", hideValues=True,
              selectedPath="^.catalog.components.selectedPath", flex=1, min_height=0, overflow="auto")
    detail = inspect.contentPane(class_="detail", display="flex", flex_direction="column", flex=1, min_width=0, min_height=0)
    detail.div("^.current.collection", class_="eyebrow")
    detail.h2("^.current.name")
    detail.div("^.current.description", class_="description")
    body = detail.tabContainer(selectedPage="^.section", default_selectedPage="parameters",
                               flex=1, min_height=0, tabMode="underline", hidden="^.empty")
    params = body.contentPane(title="Parameters", pageName="parameters", display="flex", flex_direction="column")
    params.div("^.current.message", class_="hint")
    table(params, ".current.params", [
        ("name", "Parameter", "23%"), ("dtype", "Type", "10%"), ("kind", "Origin", "15%"),
        ("owner", "Declared by", "22%"), ("scope", "Scope", "13%"), ("count", "Also used by", "17%")
    ], selectedId="^.row", class_="parameter-grid")
    impact = params.div(class_="impact")
    impact.strong("^.impactTitle")
    impact.div("^.signature")
    impact.div("^.impactText")
    code = body.contentPane(title="Source & methods", pageName="source", height="100%").div(
        class_="workspace", display="flex", height="100%")
    methods = code.contentPane(class_="methods", overflow="auto")
    methods.tree(storepath=".current.methods", hideValues=True, labelAttribute="caption",
                 selectedPath="^.method", height="100%")
    editor = code.contentPane(flex=1, min_width=0, min_height=0, display="flex", flex_direction="column")
    editor.div("^.location", class_="hint")
    editor.pre("^.code", class_="source-code", flex=1, min_height=0)
    imports = body.contentPane(title="Module imports", pageName="imports", display="flex", flex_direction="column")
    imports.div("^.current.importsCaption", class_="hint")
    table(imports, ".current.imports", [
        ("name", "Module", "37%"), ("status", "Resolution", "18%"), ("path", "Target or import site", "41%")
    ])
    examples = body.contentPane(title="Examples", pageName="examples", height="100%").div(
        datapath=".examples", display="flex", flex_direction="column", height="100%", min_height=0)
    bar = examples.div(class_="example-bar")
    bar.div(node_label="picker")
    bar.button("New from example", action="studio.newExample")
    bar.button("Save example", action="studio.saveExample", variant="primary", disabled="^.busy")
    bar.strong("^studio.themeLabel", margin_left="auto")
    split = examples.div(class_="workspace", display="flex", flex=1, min_height=0)
    form = split.div(class_="example-form", display="flex", flex_direction="column", overflow="auto")
    form.textbox(value="^.title", lbl="Example name", live=True, aria_label="Example name")
    form.div(node_label="fields", class_="example-fields")
    form.dataController(func="studio.exampleFields", draft="^.draft")
    form.button("Preview changes", action="studio.tryExample")
    form.div("^.status", role="status", class_="example-status")
    split.div(node_label="sample", class_="example-sample", flex=1, min_width=0, overflow="auto")
    split.dataController(func="studio.renderExample", revision="^.revision")
    bar.dataController(func="studio.exampleList", path="^studio.catalog.components.selectedPath",
                       version="^.version", section="^studio.section", _onBuilt=True)
    examples.dataController(func="studio.chooseExample", selected="^.selected")
    bar.button("Theme bindings", hidden="^studio.noTheme", action="this.SET('.bindingsOpen', true)")
    dialog = examples.dialog(title="Theme bindings · Base", open="^.bindingsOpen", width="min(94vw, 1060px)",
                             height="min(85vh, 660px)", resizable=True)
    panel = dialog.frame.center.div(height="100%", display="flex", flex_direction="column", padding="0 12px")
    panel.div("^studio.current.states", class_="hint")
    table(panel, "studio.current.bindings", [
        ("part", "Part", "9%"), ("variant", "Variant", "9%"), ("state", "State", "9%"),
        ("property", "Property", "10%"), ("dtype", "Type", "9%"), ("axis", "Axis", "5%"),
        ("variable", "Passive input", "24%"), ("source", "Base source or fallback", "25%")
    ], wrap=True, class_="theme-bindings")
    docs = body.contentPane(title="Documentation", pageName="docs", height="100%")
    docs.markdownPreview(value="^.current.guide", height="100%")
    catalog = tabs.contentPane(title="Preview & examples", pageName="catalog", height="100%")
    catalog.gramlotCatalog(datapath=".catalog", height="100%")
    page.dataController(func="studio.inspect", path="^.catalog.components.selectedPath", _onBuilt=True)
    page.dataController(func="studio.showImpact", row="^.row")
    page.dataController(func="studio.showCode", selection="^.method")


def shell(root, active):
    # The active designer owns the theme for the entire Studio shell.
    if active == "/theme/":
        layout = root.div(class_="studio-shell", style="^designer.editorStyle", **{"data-theme": "^designer.mode"})
    else:
        layout = root.div(class_="studio-shell", style="^studio.themeStyle", **{"data-theme": "^studio.themeMode"})
    nav = layout.nav(aria_label="Gramlot Studio", class_="studio-nav")
    nav.strong("G", title="Gramlot Studio")
    for title, icon, path in (
        ("Theme Designer", "palette", "/theme/"),
        ("Component Designer", "layers", "/"),
        ("Page Designer", "document", None),
        ("Documentation", "book", "https://gramlot.readthedocs.io/en/latest/"),
        ("Settings", "settings", None),
        ("Logout", "logout", None),
    ):
        if title == "Documentation":
            nav.div(flex=1)
        attrs = dict(class_="studio-link", aria_label=title, title=title)
        if path:
            link = nav.a(href=path, **attrs)
            if title == "Documentation":
                link.set_attr({"target": "_blank", "rel": "noopener"})
            if path == active:
                link.set_attr({"aria-current": "page"})
        else:
            attrs["title"] += " · " + ("Local session" if title == "Logout" else "Not available yet")
            link = nav.span(aria_disabled="true", **attrs)
        link.span(class_="studio-symbol", style=f"--studio-icon:url(/resources/themes/gramlot-index/phosphor/{icon}.svg)")
    return layout.div(class_="studio-canvas")


if __name__ == "__main__":
    grammars = ROOT / "src/gramlot/collections"
    collections = [
        json.loads((grammars / f"{name}.json").read_text())
        for name in ("buttons", "layout", "inputs", "grid", "tree", "systools", "catalog", "editors")
    ]
    is_theme = sys.argv[1:] in (["theme"], ["theme-site"])
    builder = GramlotBuilder(collections=collections)
    if is_theme:
        from theme_page import main as theme
        if sys.argv[1] == "theme-site":
            theme(builder.root.div(style="^designer.editorStyle", **{"data-theme": "^designer.mode"}))
        else:
            theme(shell(builder.root, "/theme/"))
    else:
        main(shell(builder.root, "/"))
    print(builder.to_tytx())
