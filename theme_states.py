"""State controls and paired visual samples for Theme Designer."""

STATES = ("hover", "pressed", "selected", "checked", "focus", "disabled", "dragged")


def state_editor(pane):
    container = pane.borderContainer(height="100%")
    drawer = container.contentPane(region="left", width="240px", drawer=True, drawer_label="Samples",
                                   drawer_icon="layers", drawer_minimize=False, splitter=True,
                                   display="flex", flex_direction="column", gap=".7rem", padding=".85rem",
                                   class_="td-state-drawer")
    drawer.textbox(value="^.sampleSearch", live=True, placeholder="Search widgets and icons",
                   aria_label="Search widgets and icons", width="100%")
    drawer.tree(storepath=".sampleLibrary", labelAttribute="caption", searchText="^.sampleSearch",
                checkedPaths="^.recipe.samples", hideValues=True, flex=1, min_height=0, overflow="auto")
    center = container.contentPane(region="center", min_width=0, min_height=0)
    workspace = center.div(class_="td-states")
    bar = workspace.div(class_="td-state-bar")
    choices = bar.div(role="group", aria_label="Interaction state", display="flex", flex_wrap="wrap", gap="1rem")
    for state in STATES:
        choices.checkbox(node_label=state, value=f"^.stateChecks.{state}", label=state.title(),
                         validate_onAccept="studio.chooseState")
    bar.button("Reset state", variant="quiet", action="studio.resetState", disabled="^.normalOnly")
    layout = workspace.div(class_="td-state-layout")
    settings = layout.section(class_="td-state-settings", aria_label="State settings")
    panels = settings.div(class_="td-state-panels")
    idle = panels.div(class_="td-state-idle", **{"data-state": "^.state"})
    idle.strong("Normal")
    idle.div("Select a state to adjust its appearance.")
    for state in STATES:
        block = panels.div(**{"data-inactive": f"^.hideState.{state}"}).div(datapath=f".states.{state}", class_="td-state-fields")
        block.strong(state.title())
        if state in ("selected", "checked"):
            for key in ("background", "text", "icon", "border"):
                role(block, key, key.title())
        elif state != "dragged":
            role(block, "color", {"focus": "Ring color", "disabled": "Content color"}.get(state, "Layer color"))
        if state in ("hover", "pressed", "disabled", "dragged"):
            slider(block, "opacity", "Opacity", "%", 100)
        if state in ("hover", "pressed"):
            slider(block, "durationIn", "Enter", " ms", 500, 10)
            slider(block, "durationOut", "Exit", " ms", 500, 10)
        if state == "focus":
            slider(block, "width", "Ring width", " px", 6)
        if state == "dragged":
            slider(block, "elevation", "Elevation", "", 5)
    settings.div(class_="td-transition", **{"data-inactive": "^.noTransition"}).checkbox(
        value="^.layerActive", lbl="Show layer", lbl_position="R")
    views = layout.div(class_="td-state-views", **{"data-layer": "^.layerActive"})
    for mode in ("light", "dark"):
        view = views.section(class_="td-state-view", hidden=f"^.hide{mode.title()}", style=f"^.previewStyle.{mode}",
                             aria_label=mode.title()+" state preview", **{"data-theme": mode})
        view.header(mode.title())
        for active in (False, True):
            row = view.div(class_="td-state-row", **{"data-inactive": "^.normalOnly" if active else False})
            row.strong("^.stateTitle" if active else "Normal")
            samples = row.div(class_="td-state-samples", inert=True,
                              **{"data-state": "^.state" if active else "normal"})
            samples.div(node_label="examples", class_="td-state-examples")
            samples.dataController(func="studio.stateExamples", checks="^.recipe.samples",
                                   mode=mode, active=active, _onBuilt=True)
    workspace.dataController(func="studio.statePreview", state="^.state", _onBuilt=True)


def role(parent, key, label):
    # All state blocks share the palette's public role list.
    parent.filteringSelect(lbl=label, lbl_position="L", aria_label=label, width="100%",
                           value=f"^.{key}", values="^designer.roleChoices", validate_select=True, validate_notnull=True)


def slider(parent, key, label, unit, maximum, step=1):
    line = parent.div(class_="td-state-slider")
    line.span(label)
    line.horizontalSlider(value=f"^.{key}", min=0, max=maximum, step=step, live=True, thin=True,
                          width="min(100%, 10rem)", aria_label=label)
    line.span(f"^.{key}", class_="td-reading")
    line.span(unit)
