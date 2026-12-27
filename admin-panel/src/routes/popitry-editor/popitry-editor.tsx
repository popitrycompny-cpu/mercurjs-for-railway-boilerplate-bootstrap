import { Navigate } from "react-router-dom"

// The existing FlutterCanvas host is separately hosted and currently
// unavailable. Open the working native editor instead of loading a failed
// third-party iframe with an admin bearer token.
export const PopitryEditorPage = () => <Navigate replace to="/popitry#web-widget-editor" />

export const Component = PopitryEditorPage
export default PopitryEditorPage
