package chat.rocket.pasteinput

import android.content.Context
import android.view.View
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
  var isPasteEnabled = true
  private var editText: EditText? = null

  private val receiveContentListener = OnReceiveContentListener { _, payload ->
    if (!isPasteEnabled || payload.source !in ACCEPTED_SOURCES || !PastedMedia.describesMedia(payload.clip.description)) {
      return@OnReceiveContentListener payload
    }
    val split = payload.partition { item -> item.uri != null }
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
    val found = (0 until childCount).firstNotNullOfOrNull { getChildAt(it) as? EditText }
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

  private fun copyAndDispatch(media: ContentInfoCompat) {
    val target = editText
    appContext.backgroundCoroutineScope.launch {
      val declaredMimeType = PastedMedia.declaredMediaType(media.clip.description)
      val items = (0 until media.clip.itemCount).map { media.clip.getItemAt(it) }
      val copies = items.map { item -> item to PastedMedia.copyToCache(context, item.uri, declaredMimeType) }
      val files = copies.mapNotNull { (_, file) -> file }
      val textOfUncopiedItems = copies.filter { (_, file) -> file == null }.mapNotNull { (item, _) -> item.text }.joinToString("")
      withContext(Dispatchers.Main) {
        target?.let { insertAtSelection(it, textOfUncopiedItems) }
        if (files.isNotEmpty()) {
          onPasteFiles(mapOf("files" to files))
        }
      }
    }
  }

  private fun insertAtSelection(target: EditText, text: String) {
    if (text.isEmpty()) {
      return
    }
    val start = maxOf(0, minOf(target.selectionStart, target.selectionEnd))
    val end = maxOf(0, target.selectionStart, target.selectionEnd)
    target.text.replace(start, end, text)
  }

  private companion object {
    val ACCEPTED_SOURCES = setOf(ContentInfoCompat.SOURCE_CLIPBOARD, ContentInfoCompat.SOURCE_INPUT_METHOD)
  }
}
