"""Theme Designer. The host supplies the saved themes and the Ant palette generator."""
from theme_preview import preview
from theme_style import icons_editor, geometry_editor, typography_editor, widget_editor
from theme_states import state_editor

FAMILIES = {"primary": "Primary", "secondary": "Secondary", "tertiary": "Tertiary"}


def settings(pane):
    group = pane.groupBox(aria_label="Theme colors", class_="td-form")
    heading = group.div(class_="td-colors-heading")
    heading.strong("Theme colors")
    heading.button(icon="^.lockIcon", title="^.lockLabel", aria_label="^.lockLabel",
                  action="studio.toggleLock", variant="quiet", class_="td-lock")
    fields = group.div(class_="td-seeds")
    fields.textbox(value="^.editName", lbl="Theme name", lbl_position="TL", live=True,
                   disabled="^.locked", aria_label="Theme name", width="100%")
    backgrounds = {"light": "Light background", "dark": "Dark background"}
    for key, name in (FAMILIES | backgrounds).items():
        cell = fields.div()
        label = cell.div(class_="td-seed-label")
        label.strong(name)
        if key != "primary":
            label.button(icon="refresh", title=f"Reset {name}", aria_label=f"Reset {name}",
                         variant="quiet", disabled=f"^.auto.{key}", action=f"this.SET('.recipe.{key}',null)")
        line = cell.div(class_="td-seed")
        line.colorpicker(value=f"^.picker.{key}", class_="td-picker", node_label=key,
                         disabled="^.locked", aria_label=name, validate_onAccept="studio.setColor")
        line.span(f"^.picker.{key}", class_="td-hex")
    group.div("^.nameError", role="alert")
    group.dataController(func="studio.rename", value="^.editName")


def role_matrix(pane):
    roles = (
        ("Background", "-bg", "Tinted surface"),
        ("Background hover", "-bg-hover", "Surface under the pointer"),
        ("Border", "-border", "Outline of a control"),
        ("Border hover", "-border-hover", "Outline under the pointer"),
        ("Action", "", "Main accent for an action"),
        ("Action hover", "-hover", "Action under the pointer"),
        ("Action pressed", "-active", "While the control is pressed"),
        ("Text", "-text", "Colored text"),
        ("Text hover", "-text-hover", "Text under the pointer"),
        ("Text pressed", "-text-active", "While the text is pressed"),
    )
    modes = ("light", "dark")
    panel = pane.div(class_="td-table td-role-panel")
    table = panel.table(class_="td-role-table", style="^.gridStyle", aria_label="Accent roles")
    head = table.thead()
    bands = head.tr()
    bands.th("Role", rowspan=2, scope="col")
    labels = head.tr()
    for mode in modes:
        attrs = dict(hidden=f"^.hide{mode.title()}", class_=f"td-{mode}")
        bands.th(mode.title(), colspan=len(FAMILIES), scope="colgroup", **attrs)
        for label in FAMILIES.values():
            labels.th(label, scope="col", **attrs)
    body = table.tbody()
    for title, suffix, description in roles:
        row = body.tr()
        name = row.th(scope="row")
        name.div(title)
        name.small(description)
        for mode in modes:
            for family in FAMILIES:
                key = family + suffix
                color = f"^.generated.{mode}.colors.{key}"
                cell = row.td(hidden=f"^.hide{mode.title()}", class_=f"td-{mode}")
                cell.div(class_="td-role-swatch", background=color, title=key)
                cell.span(color, class_="td-hex")
                step = cell.small()
                step.span("Step ")
                step.span(f"^.roleSteps.{mode}.{key}")


def color_scales(pane):
    panel = pane.div(class_="td-table td-scales", style="^.gridStyle")
    for mode in ("light", "dark"):
        section = panel.section(hidden=f"^.hide{mode.title()}", class_=f"td-{mode}")
        section.strong(mode.title())
        for key, label in FAMILIES.items():
            row = section.div(class_="td-ramp")
            row.strong(label)
            for step in range(1, 11):
                role = f"{key}-{step}"
                color = f"^.generated.{mode}.colors.{role}"
                sample = row.div(background=color, color=f"^.scaleInk.{mode}.{role}",
                                 title=role, class_="td-step")
                sample.strong("6 · Base" if step == 6 else str(step))
                sample.span(color, class_="td-hex")


def surfaces(pane):
    panel = pane.div(class_="td-table td-surfaces", style="^.gridStyle")
    for mode in ("light", "dark"):
        section = panel.section(hidden=f"^.hide{mode.title()}", class_=f"td-{mode}")
        section.strong(mode.title())
        for key, title in (("bg-container", "Page"), ("bg-layout", "Layout and toolbar"),
                           ("bg-base", "Fields"), ("bg-elevated", "Raised panels"),
                           ("fill-secondary", "Subtle fill"), ("fill", "Contrasted fill")):
            row = section.div(class_="td-surface-row", background=f"^.generated.{mode}.colors.{key}")
            heading = row.div(class_="td-surface-heading")
            heading.strong(title)
            heading.span(f"^.generated.{mode}.colors.{key}", class_="td-hex")
            labels = row.div(class_="td-surface-labels")
            for role, name in (("text", "Text"), ("text-secondary", "Secondary"),
                               ("text-tertiary", "Tertiary"), ("link", "Link")):
                labels.span(name, color=f"^.generated.{mode}.colors.{role}",
                            title=f"^.generated.{mode}.colors.{role}")
        for key, name in (("border", "Border"), ("border-secondary", "Divider")):
            line = section.div(class_="td-surface-heading")
            line.span(name)
            line.div(flex=1, height="2px", background=f"^.generated.{mode}.colors.{key}")
            line.span(f"^.generated.{mode}.colors.{key}", class_="td-hex")


def all_colors(pane):
    panel = pane.div(class_="td-table td-index", style="^.gridStyle")
    panel.div(flex="none").textbox(value="^.colorSearch", live=True, placeholder="Search colors or groups",
                  aria_label="Search colors", width="min(100%, 22rem)")
    panel.div(node_label="colorGroups", class_="td-color-groups")
    panel.dataController(func="studio.colorGroups", search="^.colorSearch",
                         choices="^.roleChoices", _onBuilt=True)


def matrix(pane):
    settings(pane)
    views = pane.tabContainer(selectedPage="^.view", tabMode="tabs", flex=1, min_height=0)
    for title, key, build in (("Accents", "accents", role_matrix), ("Color scales", "scales", color_scales),
                              ("Surfaces", "surfaces", surfaces), ("All colors", "all", all_colors)):
        build(views.contentPane(title=title, pageName=key, height="100%", overflow="auto"))


def help_panel(parent):
    dialog = parent.dialog(title="How to read the palette", open="^.helpOpen", width="540px", height="480px")
    guide = dialog.frame.center.div(overflow="auto", padding="1rem", height="100%")
    for title, text in (
        ("Colors", "Choose Primary. Secondary and Tertiary follow it until you pick their own colors. "
         "Reset reconnects a color to Primary."),
        ("Accents", "Each sample shows a semantic color, its hex value and its source step. "
         "Filled buttons may use another step for contrast."),
        ("Surfaces", "Compare text and links on each background. Hover over a label to see its color."),
        ("All colors", "Search by group or by color name."),
        ("Color scales", "Each row shows ten Ant shades. Step 6 is the base color in each mode. "
         "Action and text hover use step 5 in Light and step 7 in Dark. Pressed reverses them."),
        ("Preview and save", "Unlock Theme colors to edit the name and colors. New themes start unlocked. Save stores the recipe and CSS "
         "in this browser. Export CSS downloads the stylesheet. Changing device or screen only changes the preview.")
    ):
        guide.h3(title)
        guide.p(text)


def main(root):
    page = root.div(datapath="designer", class_="td-page")
    tools = page.header(node_label="heading", class_="td-tools", aria_label="Theme Designer")
    identity = tools.div(node_label="identity", class_="td-identity")
    title = identity.div(node_label="title", class_="td-title")
    title.h1("^.name", title="^.name")
    selector = title.menu(node_label="selector", presentation="bar", icon_size=26, labelPosition="tooltip", aria_label="Theme selection")
    selector.menuline(caption="Themes", icon="palette", disabled="^.busy",
                     node_label="themes").menu(node_label="options")
    bands = tools.div(class_="td-bands")
    for role in ("primary", "secondary", "tertiary", "primary-bg", "primary-border"):
        band = bands.div(background=f"var(--gramlot-color-{role})", title=role.replace("-", " ").title())
        band.span(f"^.bands.{role}.hex", color=f"^.bands.{role}.ink")
    actions = page.menu(node_label="commands", presentation="bar", icon_size=18, aria_label="Theme commands", class_="td-commands")
    modes = actions.menuline(group=True).div(class_="td-options td-modes")
    modes.span("Light")
    modes.checkbox(value="^.dark", mode="switch", lbl="Dark", lbl_position="R")
    modes.checkbox(value="^.compare", mode="switch", lbl="Compare", lbl_position="R")
    modes.dataFormula(result_path=".mode", func="studio.editorMode", dark="^.dark", _onBuilt=True)
    actions.spacer(flex=1)
    status = actions.menuline(group=True).span(role="status", class_="td-status", title="^.status",
                                               aria_label="^.status", icon="^.statusIcon")
    status.dataFormula(result_path=".statusIcon", func="studio.statusIcon", status="^.status", _onBuilt=True)
    for caption, icon, command in (("Save", "save", "save"), ("Duplicate", "copy", "duplicate")):
        actions.menuline(caption=caption, icon=icon, action="studio." + command, disabled="^.busy")
    actions.menuline(caption="Export CSS", icon="download", action="studio.css")
    actions.menuline(tooltip="Help", aria_label="Help", icon="help", action="studio.help")
    help_panel(page)
    devices = page.div(class_="td-options", hidden="^.paletteOpen")
    devices.strong("^.widgetCaption", class_="td-widget-caption")
    devices.div(node_label="variants", hidden="^.noVariants")
    devices.dataController(func="studio.variantOptions", widget="^.widget", _onBuilt=True)
    devices.dataFormula(result_path=".previewVariant", func="studio.variant", choice="^.variantChoice", _onBuilt=True)
    devices.radioButtonText(value="^.device", values="desktop:Desktop,touch:Touch", cols=2, aria_label="Input mode")
    devices.radioButtonText(value="^.screen", values="large:Large,small:Small", cols=2, aria_label="Screen size")
    tabs = page.tabContainer(selectedPage="^.tab", tabMode="underline", flex=1, min_height=0)
    palette = tabs.contentPane(title="Palette", pageName="palette", height="100%")
    matrix(palette.div(class_="td-matrix"))
    geometry_editor(tabs.contentPane(title="Geometry", pageName="geometry", height="100%"))
    typography_editor(tabs.contentPane(title="Typography", pageName="typography", height="100%"))
    icons_editor(tabs.contentPane(title="Icons", pageName="icons", height="100%"))
    state_editor(tabs.contentPane(title="States", pageName="states", height="100%"))
    samples = tabs.contentPane(title="Preview", pageName="preview", height="100%")
    layout = samples.borderContainer(height="100%")
    drawer = layout.contentPane(region="left", width="min(260px, 80%)", drawer="close",
                                drawer_label="Widgets", drawer_icon="layers", drawer_minimize=False, splitter=True,
                                display="flex", flex_direction="column", gap=".7rem", padding=".85rem",
                                class_="td-widget-drawer")
    drawer.textbox(value="^.widgetSearch", live=True, placeholder="Search widgets", aria_label="Search widgets",
                   width="100%")
    drawer.tree(storepath=".widgetLibrary", labelAttribute="caption", searchText="^.widgetSearch",
                selectedPath="^.widgetPath", hideValues=True, flex=1, min_height=0, overflow="auto")
    drawer.dataController(func="studio.selectWidget", path="^.widgetPath", _onBuilt=True)
    widget_editor(layout)
    page.style("^.widgetCss")
    center = layout.contentPane(region="center", min_width=0, min_height=0)
    preview(center.div(class_="td-viewport", **{"data-device": "^.device", "data-screen": "^.screen"}))
    page.dataController(func="studio.generate", recipe="^.recipe", locked="^.locked", hover="^.states.hover.opacity", pressed="^.states.pressed.opacity", _onBuilt=True)
    page.dataController(func="studio.edited", states="^.states", recipe="^.recipe")
    page.dataController(func="studio.appearance", states="^.states", mode="^.mode", generated="^.generated", name="^.name", themeId="^.id", _onBuilt=True)
    page.dataController(func="studio.display", mode="^.mode", compare="^.compare", tab="^.tab", widget="^.widget", _onBuilt=True)
    page.dataController(func="studio.themeOptions", saved="^.saved", themeId="^.id", mode="^.mode", _onBuilt=True)
    page.dataController(func="studio.restoreDraft", _onBuilt=True)
