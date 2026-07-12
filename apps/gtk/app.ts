import app from 'ags/gtk4/app'
import style from './src/assets/style.scss'
import Assistant from './src/widget/Assistant'
import Dashboard from './src/widget/Dashboard'

app.start({
  css: style,
  main() {
    app.get_monitors().map(Assistant)
    Dashboard()
  },
})
