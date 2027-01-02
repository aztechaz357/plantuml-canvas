# Changelog

**English** | [日本語](https://github.com/aztechaz357/canvext-for-plantuml/blob/main/packages/vscode-extension/CHANGELOG.ja.md)

## 0.31.0

- The name changed from PlantUML Canvas to **Canvext for PlantUML**, and it is now a separate extension (`aztechaz357.canvext-for-plantuml`). If you used PlantUML Canvas, uninstall it after installing this one. Your PlantUML files, including the positions you set by dragging, work as before
- Settings start with `canvextPlantuml.` instead of `plantumlCanvas.`. If you changed a setting or assigned a keyboard shortcut, please set it again
- The [browser version](https://aztechaz357.github.io/canvext-for-plantuml/app/) and the [GitHub repository](https://github.com/aztechaz357/canvext-for-plantuml) have moved

## 0.30.0

- You can now choose how to delete a container in every diagram that lets you select one: packages in class diagrams, containers in component diagrams, states with states inside, and partitions and groups in activity diagrams. **Delete container only** keeps what is inside, and **Delete with contents** deletes it too
- If a line or note is attached to the container itself, **Delete container only** is refused with the reason
- The Delete key now deletes a package in a class diagram together with its classes, as in the other diagrams. Before, it deleted only the package. Press Ctrl+Z to undo

## 0.29.0

- Component diagrams have a new line kind, **Provided and required** `-(0-`, which joins the ball of a provided interface to the socket of a required interface. **Reverse** swaps the two sides
- In component diagrams, the toolbar for a selected line no longer covers its balls, sockets, arrowheads or text

## 0.28.1

- **Check with PlantUML** now draws the socket of a required interface (`-(0-`, `-0)-`, `--(` and so on) as an arc. It was drawn as a full circle, so it could not be told apart from a provided interface

## 0.28.0

- **Add member** on a class is now two buttons, **Add attribute** and **Add method**. If you leave out the parentheses of a method, `()` is added for you

## 0.27.1

- The delete buttons now say what happens to the contents. For a package in a class diagram, **Remove frame** is now **Delete package only**, as the classes inside are kept. For a container with elements inside in a component diagram, and a state with states inside in a state diagram, the button is now **Delete with contents**

## 0.27.0

- Diagrams now follow the [UML 2.5.1](https://www.omg.org/spec/UML/2.5.1/) notation. Your code is not changed
  - Class diagrams: abstract class names are in italics, `enum` is shown as `«enumeration»`, attributes and operations are in separate compartments, and the names of static members are underlined
  - Component diagrams: dependencies and associations have open arrowheads, and a package with contents has its name in the tab at the top left
  - Activity diagrams: conditions are diamonds, and the text on their branches is in square brackets, such as `[yes]`
  - Arrows in state and activity diagrams have open arrowheads

## 0.26.1

- Packages in class diagrams are now drawn as folders with the name in a tab at the top left, as in UML and PlantUML

## 0.26.0

- A new button above the diagram, **Check with PlantUML**, shows how PlantUML itself draws your code, along with any errors it reports. PlantUML is built into the extension, so you need neither Java nor a server, and your code is never sent anywhere. This makes the download about 2.5 MB

## 0.25.1

- Fixed the button that switches between light and dark doing nothing right after an update. The diagram now changes at once, and a message offers to reload the window so that your choice can be saved

## 0.25.0

- The buttons, messages and tooltips in the diagram are now in English. They still appear in Japanese when the display language of VS Code is Japanese. The [browser version](https://aztechaz357.github.io/canvext-for-plantuml/app/) follows the language of the browser
- Participants, states and other elements you add from the diagram also get an English name to start with, such as `Participant1`
- Decisions and loops you add to activity diagrams now start with `yes` and `no` on their lines, in either display language. Text already in your files stays as it is
- When the display language is Japanese, screen readers now read the zoom buttons in Japanese
- The images on the extension page now show the English version

## 0.24.0

- The descriptions of the extension, its settings and its commands are now in English. They still appear in Japanese when the display language of VS Code is Japanese
- The extension page and this changelog are now in English too, with a link to the Japanese version at the top

## 0.23.0

- A new button above the diagram, **明暗を切り替える** (Switch between light and dark), changes only the diagram and leaves the VS Code theme alone. Your choice is saved in the setting `plantumlCanvas.theme`

## 0.22.1

- Fixed messages occasionally overlapping in sequence diagrams when an activation starts after messages placed side by side with `&`

## 0.22.0

- Choose the colors of the diagram with the new setting `plantumlCanvas.theme`. With `light`, the diagram stays light even when VS Code uses a dark theme. Open diagrams change right away

## 0.21.3

- The editor title buttons that open the diagram or the code to the side now have icons that match the color and shape of the extension's icon, so they are easier to spot

## 0.21.2

- Fixed outside components occasionally overlapping a container in component diagrams

## 0.21.1

- Classes with the same name in different packages are no longer merged into one. They appear in the same number and places as in PlantUML, and lines connect to the same classes

## 0.21.0

- Lines written as `class A extends B` or `implements` can now be deleted in the diagram and switched between inheritance and implementation
- Deleting a parent class also removes its name from `extends` and similar clauses
- Lines from `interface A implements B` and the kind of undeclared parents now look the same as in PlantUML
- An edit that would put two classes joined by `extends` or similar into different packages is now refused with a reason, because PlantUML would draw the parent twice

## 0.20.0

- After you add a class or package and name it, a single Ctrl+Z now takes you back to before you added it. The same goes for participants, states, components, actions and other elements in the other diagrams
- A new element is written to the code when you finish naming it or press Escape

## 0.19.0

- Selecting a class, line or other element in the diagram now highlights its line in the code and scrolls to it
- Moving the cursor in the code now highlights the matching place in the diagram. This works in all five kinds of diagram
- Fixed the zoom buttons appearing white in dark themes

## 0.18.0

- Lines in class diagrams now go around the classes between them instead of passing behind
- Line labels and multiplicities are no longer hidden by class boxes
- Two or more lines from a class to itself no longer overlap

## 0.17.0

- Add, rename and delete `enum` and `abstract class`, and edit their members, in the diagram
- Select a class to switch it between class, interface, abstract class and `enum`

## 0.16.1

- Fixed inner components occasionally appearing outside their container in component diagrams

## 0.16.0

- The diagram now has colors that suit dark themes. Open diagrams change as soon as you switch themes

## 0.15.1

- Added images showing how to use the extension and a changelog to the Marketplace page
- Fixed the text of a message that starts an activation sometimes slightly overlapping messages placed side by side with `&` in sequence diagrams

## 0.15.0

- Edit activity diagrams visually: add actions, branches, loops, parallel flows and ends, change text and conditions, add branches, and delete them

## 0.14.0

- Edit component diagrams visually: add components and lines, change their names, kinds and directions, and delete them. Drag components to move them

## 0.13.0

- Component diagrams are now shown, along with use case and deployment diagrams

## 0.12.0

- Activity diagrams are now shown

## 0.11.0

- Notes in state diagrams are now shown, and states can be moved by dragging

## 0.10.0

- Edit state diagrams visually

## 0.9.0

- State diagrams are now shown

## 0.8.0

- Reorder participants and messages in sequence diagrams by dragging

## 0.7.0

- Add, change and delete participants and messages in sequence diagrams visually

## 0.6.0

- Activations, frames, notes and boxes in sequence diagrams are now shown

## 0.5.0

- Participants and messages in sequence diagrams are now shown

## 0.4.0

- Draw and change aggregation, composition and dependency lines in the diagram

## 0.3.0

- Classes referred to by notes or `hide` can now be renamed and deleted in the diagram

## 0.2.0

- Opening a class diagram file now opens the diagram on the right automatically

## 0.1.2

- Added an icon for the extension

## 0.1.1

- `.pu`, `.iuml` and `.wsd` files can now be opened as diagrams
- Fixed Ctrl+S in the diagram sometimes saving the content from before the edit

## 0.1.0

- First version. Edit class diagrams both as code and visually
