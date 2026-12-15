"""Application Style defaults and permitted user adjustments."""


import json
from pathlib import Path

ICON_ROLES = json.loads((Path(__file__).resolve().parent / "core" /
                        "js/themes/gramlot-index/phosphor/preset.json").read_text())["colors"]


def design_workspace(tab):
    layout = tab.borderContainer(height="100%")
    panel = layout.contentPane(region="right", width="min(27rem, 42%)", splitter=True, padding=".75rem")
    controls = panel.tabContainer(tabMode="tabs", height="100%")
    canvas = layout.contentPane(region="center", overflow="auto", padding="1rem")
    return canvas.div(class_="td-design-previews"), controls


def sample(canvas, mode):
    view = canvas.section(style=f"^.previewStyle.{mode}", hidden=f"^.hide{mode.title()}", class_="td-design-view")
    view.strong(mode.title(), class_="td-design-mode")
    return view


def adjustments(tabs, fields):
    pane = tabs.contentPane(title="Limits", overflow="auto", padding="1rem", datapath=".recipe.style")
    pane.h3("User adjustments")
    pane.p("Choose the range available in Settings. Equal limits hide the control.")
    for key, label in fields:
        pane.h4(label)
        form = pane.div(class_="td-design-fields")
        for bound, caption in (("min", "Minimum"), ("max", "Maximum")):
            form.span(caption)
            form.horizontalSlider(value=f"^.{bound}.{key}", min=-4 if bound=="min" else f"^.defaults.{key}",
                                  max=4 if bound=="max" else f"^.defaults.{key}", thin=True, live=True,
                                  step=1, width="min(100%, 10rem)", aria_label=f"{label} {caption.lower()}")
            form.span(f"^.{bound}.{key}")


def setting(form, key, label, low=-4, high=4):
    form.span(label)
    form.horizontalSlider(value=f"^.{key}", min=low, max=high, thin=True, step=1, live=True,
                          width="min(100%, 10rem)", aria_label=label)
    form.span(f"^.{key}")


def application_options(settings):
    settings.h3("Application style")
    controls = settings.formlet(columns=1, lbl_position="L")
    controls.filteringSelect(width="min(100%, 12rem)", lbl="Base theme", value="^.recipe.style.base", values="^.baseChoices",
                             validate_select=True, validate_notnull=True, aria_label="Base theme")
    settings.dataController(func="studio.chooseBase", name="^.recipe.style.base")
    controls.checkbox(lbl="Branded", value="^.recipe.style.branded", aria_label="Branded")
    controls.filteringSelect(width="min(100%, 12rem)", lbl="Color variant", value="^.recipe.style.defaults.palette", values="^.paletteChoices",
                             hidden="^.recipe.style.branded", validate_select=True, validate_notnull=True, aria_label="Color variant")
    controls.checkbox(lbl="Animations and transitions", value="^.recipe.style.defaults.motion", aria_label="Animations and transitions")
    controls.filteringSelect(width="min(100%, 12rem)", lbl="Toolbar labels", value="^.recipe.style.defaults.labelPosition",
                             values="auto:Automatic,beside:Beside,below:Below,tooltip:Icons only",
                             validate_select=True, validate_notnull=True, aria_label="Toolbar labels")


def geometry_editor(tab):
    canvas, tabs = design_workspace(tab)
    pane = tabs.contentPane(title="Shape", overflow="auto", padding="1rem")
    settings = pane.div(class_="td-design-settings")
    settings.strong("Shape and spacing")
    form = settings.div(datapath=".recipe.style", class_="td-design-fields")
    fields = (("roundness", "Rounding"), ("density", "Density"))
    for key, label in fields:
        setting(form, f"defaults.{key}", label, f"^.min.{key}", f"^.max.{key}")
    settings.strong("Surface")
    choices = settings.div(class_="td-surface-choices", role="group", aria_label="Surface",
                           **{"data-surface": "^.recipe.style.surface"})
    for shape in ("flat", "bevel", "convex", "concave"):
        choices.button(shape.title(), variant="quiet", node_label=shape, action="studio.chooseSurface",
                       class_=f"td-shape-{shape}", **{"aria-pressed": f"^.recipe.style.surface:={{}} === '{shape}'"})
    relief = settings.div(datapath=".recipe.style", class_="td-surface-controls",
                          **{"data-surface": "^.surface"})
    for key, label in (("bevel", "Intensity"), ("gloss", "Gloss")):
        relief.span(label)
        relief.horizontalSlider(value=f"^.{key}", min=0, max=100, step=1, live=True, thin=True,
                                width="min(100%, 10rem)", aria_label=label, disabled="^.surface:={} === 'flat'")
        reading = relief.div()
        reading.span(f"^.{key}")
        reading.span("%")
    relief.span("Light direction")
    relief.slider2d(point="^.light", min=-1, max=1, step=.05, width="8rem", height="8rem",
                    aria_label="Light direction", disabled="^.surface:={} === 'flat'")
    adjustments(tabs, fields)
    app = tabs.contentPane(title="Application", overflow="auto", padding="1rem")
    application_options(app.div(class_="td-design-settings"))
    for mode in ("light", "dark"):
        view = sample(canvas, mode)
        bar = view.menu(presentation="bar", class_="surface--muted", labelPosition="^.recipe.style.defaults.labelPosition")
        bar.menuline(caption="Save", icon="save")
        bar.menuline(caption="Open", icon="folder")
        bar.menuline(caption="Settings", icon="settings")
        card = view.div(class_="td-design-card")
        card.h3("Project details")
        card.textbox(lbl="Project name", value="^.sampleName", width="100%")
        card.filteringSelect(lbl="Priority", value="^.samplePriority", values="Low,Normal,High", width="100%")
        card.checkbox(label="Notify the team", value="^.sampleNotify", mode="switch")
        actions = card.div(class_="td-design-actions")
        actions.button("Cancel", variant="quiet")
        actions.button("Save changes", variant="primary")
        view.strong("Button styles")
        row = view.div(class_="td-design-actions")
        for variant in ("primary", "secondary", "quiet"):
            row.button(variant.title(), variant=variant)


def typography_editor(tab):
    canvas, tabs = design_workspace(tab)
    pane = tabs.contentPane(title="Type", overflow="auto", padding="1rem")
    settings = pane.div(datapath=".recipe.style", class_="td-design-settings")
    settings.strong("Typeface")
    settings.filteringSelect(lbl="Family", lbl_position="L", value="^.family", aria_label="Font family",
                             values="default:Theme default,system:System UI,serif:Serif,mono:Roboto Mono",
                             validate_select=True, validate_notnull=True)
    form = settings.div(class_="td-design-fields")
    setting(form, "defaults.fontSize", "Font size", "^.min.fontSize", "^.max.fontSize")
    setting(form, "weight", "Weight")
    settings.strong("Hierarchy")
    form = settings.div(class_="td-design-fields")
    setting(form, "headingScale", "Headings")
    setting(form, "labelScale", "Labels")
    adjustments(tabs, (("fontSize", "Font size"),))
    for mode in ("light", "dark"):
        view = sample(canvas, mode)
        story = view.div(class_="td-design-card")
        story.span("DESIGN REVIEW", class_="td-type-label")
        story.h2("A new workspace", class_="td-type-heading")
        story.div("Invite your team, share a project and keep track of the next milestone.")
        story.div("Monday, 14 December · 09:30", class_="td-type-caption")
        story.div(class_="td-design-actions").button("Open project", variant="primary")
        for role, text in (("heading", "Project overview"), ("title", "Upcoming tasks"),
                           ("body", "The next review is on Friday."), ("label", "Assigned to you"),
                           ("caption", "Updated 5 minutes ago")):
            line = view.div(class_="td-type-line")
            line.small(role.title())
            line.span(text, class_=f"td-type-{role}")


def widget_editor(layout):
    drawer = layout.contentPane(region="right", width="min(340px, 85%)", drawer="close",
                                drawer_label="Customize", drawer_icon="edit", drawer_minimize=False,
                                display="flex", flex_direction="column", gap=".8rem", padding="1rem", overflow="auto")
    drawer.strong("^.widgetCaption")
    drawer.p("Choose a widget in Widgets to customize its appearance.", hidden="^.showWidget")
    fields = drawer.div(hidden="^.overview", display="grid", gap=".7rem")
    fields.filteringSelect(lbl="Variable", lbl_position="L", value="^.variable", values="^.variableChoices",
                           width="100%", aria_label="Widget variable", validate_select=True)
    fields.textbox(lbl="Value", lbl_position="L", value="^.customValue", live=True,
                   aria_label="Widget value", placeholder="For example 8px")
    variants = fields.div(hidden="^.noVariants")
    variants.checkbox(value="^.allVariants", lbl="All variants", lbl_position="R")
    variants.checkBoxText(value="^.customVariants", values="^.variantNames", hidden="^.allVariants", cols=2)
    bar = fields.menu(presentation="bar")
    bar.menuline(caption="Apply value", icon="confirm", action="studio.applyValue")
    bar.menuline(caption="Remove", icon="delete", action="studio.removeValue")
    fields.span("^.widgetError", role="status")
    drawer.strong("Customized widgets")
    drawer.div(node_label="customList", display="grid", gap=".5rem")
    drawer.dataController(func="studio.widgetList", custom="^.recipe.widgets", _onBuilt=True)


def icons_editor(tab):
    layout = tab.borderContainer(height="100%")
    options = layout.contentPane(region="right", width="min(40rem, 46%)", splitter=True,
                                 padding=".75rem", overflow="auto")
    center = layout.contentPane(region="center", min_width=0, min_height=0, padding=".75rem")
    frame = center.frameGrid(height="100%", storepath=".iconRows", rowMode="attributes", searchOn="Name:path")
    frame.grid.set_attr({"class": "gramlot-catalog-icons td-icon-library", "style": "^.iconPreviewStyle",
                         "_workspace_path": ".iconWorkspace"})
    columns = frame.grid.struct()
    columns.column(field="path", name="Name", hierarchical=">", width="38%")
    for mode in ("light", "dark"):
        band = columns.colgroup(code=mode, name=mode.title())
        for weight in ("regular", "fill"):
            band.column(field=f"{mode}_{weight}", name=weight.title(), format="icon", align="center", width="12.5%")
    columns.column(field="membership", name="Custom", align="center", width="12%", check="multiple",
                   checked="^.iconChecked", checkedField="member", checkStateField="checkState")
    frame.dataController(func="studio.iconRows", selection="^.recipe.iconSet", tab="^.tab", _onBuilt=True)
    frame.dataController(func="studio.chooseIcons", checked="^.iconChecked")
    frame.dataController(func="studio.iconStyle", preset="^.recipe.iconPreset", state="^.iconState", trial="^.iconTrial",
                         generated="^.generated", _onBuilt=True)
    frame.dataController(func="studio.iconPalette", mode="^.mode", preset="^.recipe.iconPreset",
                         generated="^.generated", _onBuilt=True)
    frame.dataController(func="studio.iconColumns", mode="^.mode", compare="^.compare", _onBuilt=True)
    frame.toolbar.menuline(group=True).strong("^.iconState", text_transform="capitalize")
    controls = options.tabContainer(tabMode="tabs", height="100%")
    for kind, title in (("icon", "Icon"), ("box", "Icon Box")):
        panel = controls.contentPane(title=title, pageName=kind, overflow="auto", padding=".5rem")
        icon_appearance(panel, kind)
    icons = controls.contentPane(title="Commands", overflow="auto", padding=".5rem", display="grid",
                                 align_content="start", gap="1rem")
    icons.h3("Command icons")
    fields = icons.formlet(columns=1, lbl_position="L")
    fields.filteringSelect(width="min(100%, 12rem)", lbl="Command", value="^.command", values="^.iconChoices",
                           validate_select=True, validate_notnull=True, aria_label="Command")
    fields.filteringSelect(width="min(100%, 12rem)", lbl="Phosphor icon", value="^.replacement", values="^.replacementChoices",
                           validate_select=True, validate_notnull=True, aria_label="Phosphor icon")
    icons.dataController(func="studio.readIcon", command="^.command", mappings="^.recipe.style.icons", _onBuilt=True)
    icons.button("Apply icon", icon="confirm", action="studio.setIcon")
    icons.div("^.iconSummary")


def icon_appearance(panel, kind):
    box = kind == "box"
    settings = panel.div(datapath=".recipe.iconPreset", class_="td-icon-geometry")
    dimensions = (("box.radius", "Radius", 0, 32), ("box.padding", "Padding", 0, 16)) if box else (
        ("icon.size", "Icon size", 10, 48),)
    for key, label, low, high in dimensions:
        control = settings.div()
        control.span(label)
        control.horizontalSlider(value=f"^.{key}", min=low, max=high, step=1, thin=True, live=True,
                                 width="min(100%, 8rem)", aria_label=label)
        control.span(f"^.{key}")
    grid = panel.div(class_=f"td-icon-matrix td-icon-{kind}")
    head = grid.div(class_="td-icon-labels")
    for caption in (("State", "Background", "Border", "Border color") if box else ("State", "Color", "Opacity")):
        head.strong(caption)
    for state in ("Normal", "Hover", "Selected", "Checked"):
        key = kind + ("" if state == "Normal" else state)
        group = grid.div(node_label=state.lower(), role="group", aria_label=state, class_="td-icon-state",
                         connect_onpointerenter="studio.previewIconState", connect_onfocusin="studio.previewIconState")
        group.strong(state)
        if box:
            icon_color(group, key, "background", f"{state} background")
            group.checkbox(value=f"^.recipe.iconPreset.{key}.border", mode="switch", aria_label=f"{state} border")
            icon_color(group, key, "outline", f"{state} border color")
        else:
            icon_color(group, key, "color", f"{state} icon")
            opacity = group.div(class_="td-icon-opacity")
            opacity.horizontalSlider(value=f"^.recipe.iconPreset.{key}.opacity", min=0, max=100, step=1,
                                     thin=True, live=True, width="100%", aria_label=f"{state} opacity")
            opacity.span(f"^.recipe.iconPreset.{key}.opacity")

    panel.small("Hover over a color to preview it on the icons. Click to apply.",
                class_="td-icon-hint")


def icon_color(group, key, field, label):
    choices = {
        "color": ("text", "text-secondary", "primary", "secondary", "tertiary", "error"),
        "background": ("bg-container", "bg-elevated", "primary-bg", "secondary-bg", "tertiary-bg", "error-bg"),
        "outline": ("border", "border-secondary", "primary", "secondary", "tertiary", "error"),
    }[field]
    target = f"{key}.{field}"
    bar = group.menu(presentation="bar", class_="td-role-select", aria_label=label)
    popup = bar.menuline(caption=f"^.iconFields.{target}.caption", style=f"^.iconFields.{target}.style",
                         class_="td-role-current", aria_label=label).menu()

    def option(menu, role):
        menu.menuline(node_label=role, caption=f"^.iconOptions.{role}.caption",
                      style=f"^.iconOptions.{role}.style", class_="td-role-option",
                      connect_onpointerenter="studio.tryIconColor", connect_onpointerleave="studio.endIconTrial",
                      action="studio.pickIconColor", **{"data-field": target})

    for role in choices:
        option(popup, role)
    popup.menuline("-")
    more = popup.menuline(caption="More colors").menu()
    for role in ICON_ROLES:
        if role not in choices:
            option(more, role)
