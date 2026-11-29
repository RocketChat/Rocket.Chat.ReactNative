package chat.rocket.pasteinput

import android.content.Context
import android.view.View
import android.view.ViewGroup
import android.widget.EditText
import androidx.core.view.ContentInfoCompat
import androidx.core.view.OnReceiveContentListener
import androidx.core.view.ViewCompat
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

class PasteInputView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  private val onPasteFiles by EventDispatcher()
  private var editText: EditText? = null

  private val receiveContentListener = OnReceiveContentListener { _, payload ->
    val isClipboardPaste = payload.source == ContentInfoCompat.SOURCE_CLIPBOARD
    val holdsMedia = isClipboardPaste && PastedMedia.describesMedia(payload.clip.description)
    val split = payload.partition { item -> holdsMedia && item.uri != null }
    split.first?.let { copyAndDispatch(it) }
    split.second
  }

  override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) = Unit

  override fun onViewAdded(child: View) {
    super.onViewAdded(child)
    attachToEditText()
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    attachToEditText()
  }

  override fun onDetachedFromWindow() {
    detachFromEditText()
    super.onDetachedFromWindow()
  }

  private fun attachToEditText() {
    val found = findEditText(this)
    if (found == null || found === editText) {
      return
    }
    detachFromEditText()
    ViewCompat.setOnReceiveContentListener(found, PastedMedia.MIME_TYPES, receiveContentListener)
    found.customInsertionActionModeCallback = PasteActionModeCallback(found.customInsertionActionModeCallback, found)
    found.customSelectionActionModeCallback = PasteActionModeCallback(found.customSelectionActionModeCallback, found)
    editText = found
  }

  private fun detachFromEditText() {
    editText?.let {
      ViewCompat.setOnReceiveContentListener(it, null, null)
      it.customInsertionActionModeCallback = (it.customInsertionActionModeCallback as? PasteActionModeCallback)?.wrapped
      it.customSelectionActionModeCallback = (it.customSelectionActionModeCallback as? PasteActionModeCallback)?.wrapped
    }
    editText = null
  }

  private fun findEditText(view: ViewGroup): EditText? {
    for (index in 0 until view.childCount) {
      val child = view.getChildAt(index)
      val found = child as? EditText ?: (child as? ViewGroup)?.let { findEditText(it) }
      if (found != null) {
        return found
      }
    }
    return null
  }

  private fun copyAndDispatch(media: ContentInfoCompat) {
    val uris = (0 until media.clip.itemCount).mapNotNull { media.clip.getItemAt(it).uri }
    appContext.backgroundCoroutineScope.launch {
      val files = uris.mapNotNull { PastedMedia.copyToCache(context, it) }
      if (files.isEmpty()) {
        return@launch
      }
      withContext(Dispatchers.Main) {
        onPasteFiles(mapOf("files" to files))
      }
    }
  }
}
