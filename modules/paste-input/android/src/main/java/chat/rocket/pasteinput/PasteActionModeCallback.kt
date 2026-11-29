package chat.rocket.pasteinput

import android.view.ActionMode
import android.view.Menu
import android.view.MenuItem
import android.widget.EditText

class PasteActionModeCallback(
  val wrapped: ActionMode.Callback?,
  private val editText: EditText
) : ActionMode.Callback {
  override fun onCreateActionMode(mode: ActionMode, menu: Menu): Boolean =
    wrapped?.onCreateActionMode(mode, menu) ?: true

  override fun onPrepareActionMode(mode: ActionMode, menu: Menu): Boolean =
    wrapped?.onPrepareActionMode(mode, menu) ?: false

  override fun onActionItemClicked(mode: ActionMode, item: MenuItem): Boolean {
    if (item.itemId == android.R.id.paste || item.itemId == android.R.id.pasteAsPlainText) {
      editText.onTextContextMenuItem(item.itemId)
      mode.finish()
      return true
    }
    return wrapped?.onActionItemClicked(mode, item) ?: false
  }

  override fun onDestroyActionMode(mode: ActionMode) {
    wrapped?.onDestroyActionMode(mode)
  }
}
