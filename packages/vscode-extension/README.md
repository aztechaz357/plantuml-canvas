# Canvext for PlantUML

**English** | [日本語](https://github.com/aztechaz357/canvext-for-plantuml/blob/main/packages/vscode-extension/README.ja.md)

Formerly [PlantUML Canvas](https://marketplace.visualstudio.com/items?itemName=aztechaz357.plantuml-canvas). If you used it, install this extension and then uninstall PlantUML Canvas. If you keep both, each of them opens a diagram.

Edit PlantUML class, sequence, activity, state and component diagrams visually or as code. Change either one and the other follows.

![Typing code adds components to the diagram. Renaming a component and drawing a line in the diagram update the code](https://github.com/aztechaz357/canvext-for-plantuml/raw/main/docs/images/guide.en.gif)

Open a PlantUML file (`.puml`, `.plantuml`, `.pu`, `.iuml` or `.wsd`) and the diagram appears on the right.

If you close the diagram, click **Open Diagram Editor to the Side** at the top right of the editor to bring it back. To stop it from opening automatically, turn off the `canvextPlantuml.openAutomatically` setting. It never opens automatically for files that cannot be shown as a diagram or that are read-only, such as past versions.

Ctrl+Z, Ctrl+Y and Ctrl+S also work on the file from the diagram. Adding an element and naming it is undone in one step.

Select a class, line or other element in the diagram, and its line in the code is highlighted and scrolled into view. Move the cursor in the code, and the matching place in the diagram is highlighted. Neither moves your cursor nor changes the file.

The diagram uses light or dark colors to match your VS Code theme. To switch only the diagram between light and dark, click **Switch between light and dark** (◐) above it. Your choice is saved in the `canvextPlantuml.theme` setting: `auto` matches the theme, while `light` and `dark` always use those colors.

To see how PlantUML itself draws your code, click **Check with PlantUML** (✓) above the diagram. If there is a mistake in the code, the error that PlantUML reports is shown. Keep it open while you edit the code, and it is drawn again. Positions you set by dragging are not used there, and `!include` lines that read other files or libraries such as `C4` are not supported.

PlantUML is built into the extension, so you need neither Java nor a server, and your code is never sent anywhere.

Buttons and messages follow the display language of VS Code: Japanese when it is Japanese, English otherwise.

## Class diagrams

![A class diagram and its code](https://github.com/aztechaz357/canvext-for-plantuml/raw/main/docs/images/class.en.png)

- Add, change and delete classes, interfaces, abstract classes and `enum`s, along with their members, relationships and packages. Select a class to change its kind.
- Double-click a name, member or line label to change it. To connect classes, drag from a handle on the edge of a class. Choose association, dependency, inheritance, implementation, aggregation or composition. For aggregation and composition, the diamond goes on the class you start from.
- Lines written in a declaration, such as `class A extends B`, can be deleted and switched between inheritance and implementation. They cannot have labels.
- Classes with the same name in different packages are shown as separate classes, as in PlantUML. While there are such classes, you can only move elements.
- Lines go around any classes in between.
- When you rename or delete a class, `note` and `hide` lines that refer to it are updated too. Notes are not shown in class diagrams yet.
- Positions you change by dragging are kept as `' @canvas-pos` comments at the end of the file.
- Lines that are not part of the diagram, such as `skinparam` and comments, are left as they are.

## Sequence diagrams

![A sequence diagram and its code](https://github.com/aztechaz357/canvext-for-plantuml/raw/main/docs/images/sequence.en.png)

Edit participants and messages in the diagram.

- Click **+ Participant** above the diagram to add a participant. Select one to rename it, change its kind or delete it.
- Drag from one participant's lifeline to another to add a message at that height. Drag down along the same lifeline to add a message to self.
- Select a message, and a panel appears at the bottom right where you can change its text and arrow or delete it. You can also change names and text by double-clicking or pressing F2.
- If deleting something would break a pair, such as the start and end of an activation, the edit is refused and the line numbers to fix are shown.
- Drag participants sideways and messages up or down to reorder them, or use the arrow buttons in the panel. Notes and activations attached to a message, and comments right above it, move with it.
- Moves in or out of a `box` or a frame such as `alt`, and moves across an activation that would change the meaning, are refused with a reason.
- Activations, frames such as `alt`, notes, `ref`, `box`, `autonumber` and dividers are shown but cannot be edited in the diagram. Colors set in the code are not shown. The numbers of lines that are not shown, such as `newpage`, are listed below the diagram.

## State diagrams

![A state diagram and its code](https://github.com/aztechaz357/canvext-for-plantuml/raw/main/docs/images/state.en.png)

Edit states and transitions in the diagram. Click **+ State** to add a state, and drag from a dot on its edge to another state to connect them. To connect to a start or an end, use its circle in the diagram or the panel that appears when you select a state. Double-click names and text to change them, and press Delete to remove an element. Drag states to move them; their positions are kept as comments at the end of the file. **Reset layout** removes all of these positions at once.

States, descriptions, transitions, nested states, regions divided by `--` and `||`, choices, `fork` and `join`, history and notes are shown. The numbers of lines that are not shown, such as `json`, are listed below the diagram.

## Activity diagrams

![An activity diagram and its code](https://github.com/aztechaz357/canvext-for-plantuml/raw/main/docs/images/activity.en.png)

Edit the flow in the diagram. At the top left, choose an action, decision, loop, parallel flow or end and click **+ Add at the end**. To add it somewhere else, select a line or an action and use the panel that appears. Double-click text and conditions to change them, and press Delete to remove an element. You can add and remove the branches of conditions and parallel flows. To reorder actions or change swimlanes and notes, edit the code.

The new syntax (`:action;`) is supported: starts and ends, actions, text on lines, branches (`if`, `switch`), loops (`while`, `repeat`), parallel flows (`fork`, `split`), groups such as `partition`, swimlanes (`|name|`) and notes. For the old syntax (`(*) -->`), the reason it cannot be shown appears instead.

## Component diagrams

![A component diagram and its code](https://github.com/aztechaz357/canvext-for-plantuml/raw/main/docs/images/component.en.png)

Edit components and lines in the diagram. Choose a kind at the top left and click **+ Element**. To add one inside a container, select the container and click **Add inside**. Drag from a dot on the edge of a component to another one to connect them, and select a line to change its kind and direction. Double-click names and text to change them, and press Delete to remove an element. Drag components and containers to move them; their positions are kept as comments at the end of the file. **Reset layout** removes all of these positions at once.

Components, interfaces, elements such as `database` and `actor`, containers such as `package`, `node` and `cloud`, ports, lines and notes are shown. Use case and deployment diagrams are shown too, because PlantUML writes them in the same way. The numbers of lines that are not shown, such as `hide` and `json`, are listed below the diagram.

## Other diagrams

Other kinds of diagram are not shown, and the reason is displayed instead. PlantUML treats code with only lines such as `A --> B` as a sequence diagram, so a class diagram needs at least one `class` declaration.

## Feedback

Report problems and request features in [GitHub Issues](https://github.com/aztechaz357/canvext-for-plantuml/issues). To try the editor before installing it, open the [browser version](https://aztechaz357.github.io/canvext-for-plantuml/app/) (it cannot save files).
