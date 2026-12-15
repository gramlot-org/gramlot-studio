"""Paired, locally scoped Gramlot samples for Theme Designer."""


def preview(pane):
    pair = pane.div(class_="td-preview")
    for mode in ("light", "dark"):
        title = mode.title()
        section = pair.section(style=f"^.previewStyle.{mode}", hidden=f"^.hide{title}",
                               class_="td-scheme", aria_label=f"{title} preview",
                               **{"data-theme": mode, "data-docked": f"^.docked.{mode}"})
        window = section.floatingPane(title=title, open=True, docked=f"^.docked.{mode}",
                                      detachable=True, titlebar=False, closable=False, collapsible=False)
        bar = window.frame.top
        bar.set_attr(height="36px")
        heading = bar.div(class_="td-titlebar")
        heading.strong(title, title="Drag to detach · Double-click to dock")
        heading.button("×", variant="quiet", hidden=f"^.docked.{mode}",
                       title=f"Dock {title} preview", aria_label=f"Dock {title} preview",
                       action=f"this.SET('.docked.{mode}', true)")
        pane = window.frame.center
        pane.div(node_label="widget", class_="td-widget", hidden="^.overview")
        pane.dataController(func="studio.widgetPreview", widget="^.widget", mode=mode, _onBuilt=True)
        overview = pane.div(hidden="^.showWidget", class_="td-overview")
        _samples(overview.div(datapath=f".preview.{mode}"))


def _samples(pane):
    actions = pane.div(class_="td-sample-actions")
    actions.button("Save", icon="save", variant="primary").dataController(
        func="studio.previewAction", message="Saved in this preview")
    actions.button("Duplicate", variant="secondary").dataController(
        func="studio.previewAction", message="Duplicated in this preview")
    actions.button("Share").dataController(func="studio.previewAction", message="Share selected")
    actions.button(icon="bookmark", variant="quiet", aria_label="Bookmark", title="Bookmark").dataController(
        func="studio.previewAction", message="Bookmarked")
    actions.button("Archive", disabled=True)
    pane.dataSetter(".feedback", "Try a button or edit the fields below.")
    pane.div("^.feedback", class_="td-feedback", role="status")

    form = pane.div(class_="td-sample-form")
    form.textbox(value="^.title", default="Studio notes", lbl="Project", lbl_position="TL", width="100%")
    form.filteringSelect(value="^.stage", default="review", values="draft:Draft,review:In review,ready:Ready",
                         lbl="Status", lbl_position="TL", width="100%")
    flags = pane.div(class_="td-sample-actions")
    flags.checkbox(value="^.notify", default=True, lbl="Notifications", lbl_position="R")
    flags.toggleButton("Pinned", icon="pin", value="^.pinned", default=True)

    lists = pane.div(class_="td-sample-lists")
    files = lists.div(class_="td-sample-box")
    files.h4("Files")
    files.dataSetter(".items.Design.Brief", "Brief", icon="document")
    files.dataSetter(".items.Design.Assets", "Assets", icon="image", badge=3)
    files.dataSetter(".items.Notes", "Notes", icon="document")
    files.tree(storepath=".items", selectedPath="^.selected", default_selectedPath="Design.Assets",
               hideValues=True, aria_label="Project files")

    icons = lists.div(class_="td-sample-box")
    icons.h4("Icons")
    for name in ("folder", "calendar", "favorite", "notification", "palette", "settings"):
        asset = "/resources/themes/gramlot-index/phosphor/" + name
        icons.dataSetter(".icons." + name, None, caption=name, regular=asset + ".svg", fill=asset + "-fill.svg")
    grid = icons.grid(storepath=".icons", rowMode="attributes", selectionMode="single", class_="td-icon-table",
                      aria_label="Regular and filled icons")
    columns = grid.struct()
    columns.column("caption", name="Name", width="44%")
    columns.column("regular", name="Regular", format="icon", align="center", width="32%")
    columns.column("fill", name="Fill", format="icon", align="center", width="24%")
