package chat.rocket.roomlistanchor

import android.content.Context
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import com.facebook.react.views.scroll.ReactScrollView
import com.facebook.react.views.scroll.ReactScrollViewHelper
import com.facebook.react.views.scroll.ScrollEventType
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.views.ExpoView

class RoomListAnchorView(context: Context, appContext: AppContext) :
  ExpoView(context, appContext), ReactScrollViewHelper.ScrollListener, View.OnAttachStateChangeListener {
  var anchorEnabled = false
  private var list: ReactScrollView? = null
  private var viewportHeight = 0
  private var viewportWidth = 0
  private var offset = 0
  private var interacting = false

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    ReactScrollViewHelper.addScrollListener(this)
    findList()?.let { bindList(it) }
  }

  override fun onDetachedFromWindow() {
    ReactScrollViewHelper.removeScrollListener(this)
    unbindList()
    super.onDetachedFromWindow()
  }

  private fun ViewGroup.findList(): ReactScrollView? {
    for (index in 0 until childCount) {
      val child = getChildAt(index)
      if (child is ReactScrollView) return child
      if (child is ViewGroup) child.findList()?.let { return it }
    }
    return null
  }

  private fun bindList(scrollView: ReactScrollView) {
    list = scrollView
    scrollView.addOnAttachStateChangeListener(this)
    interacting = false
    captureViewport(scrollView)
  }

  private fun unbindList() {
    list?.removeOnAttachStateChangeListener(this)
    list = null
  }

  override fun onViewAttachedToWindow(view: View) = Unit

  override fun onViewDetachedFromWindow(view: View) {
    if (view === list) unbindList()
  }

  private fun captureViewport(scrollView: ReactScrollView) {
    viewportHeight = scrollView.height
    viewportWidth = scrollView.width
    offset = scrollView.scrollY
  }

  override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) = Unit

  override fun dispatchTouchEvent(event: MotionEvent): Boolean {
    if (event.actionMasked == MotionEvent.ACTION_DOWN || event.actionMasked == MotionEvent.ACTION_CANCEL) {
      interacting = false
    }
    return super.dispatchTouchEvent(event)
  }

  override fun onScroll(scrollView: ViewGroup?, scrollEventType: ScrollEventType?, xVelocity: Float, yVelocity: Float) {
    if (scrollView == null || scrollView !== list) return
    when (scrollEventType) {
      ScrollEventType.BEGIN_DRAG, ScrollEventType.MOMENTUM_BEGIN -> interacting = true
      ScrollEventType.END_DRAG, ScrollEventType.MOMENTUM_END -> interacting = false
      else -> Unit
    }
    if (scrollView.height == viewportHeight) offset = scrollView.scrollY
  }

  override fun onLayout(scrollView: ViewGroup?) {
    if (scrollView !is ReactScrollView) return
    if (scrollView !== list) {
      if (list == null && ownsList(scrollView)) bindList(scrollView)
      return
    }
    val oldHeight = viewportHeight
    val oldWidth = viewportWidth
    val oldOffset = offset
    captureViewport(scrollView)
    if (!anchorEnabled || interacting || !scrollView.reactScrollViewScrollState.isFinished) return
    if (oldHeight <= 0 || viewportHeight <= 0 || oldHeight == viewportHeight || oldWidth != viewportWidth) return
    val content = scrollView.getChildAt(0) ?: return
    val maxOffset = (content.height + scrollView.paddingTop + scrollView.paddingBottom - viewportHeight).coerceAtLeast(0)
    offset = (oldOffset + oldHeight - viewportHeight).coerceIn(0, maxOffset)
    if (offset != scrollView.scrollY) scrollView.scrollTo(scrollView.scrollX, offset)
  }

  private fun ownsList(scrollView: ReactScrollView): Boolean {
    var ancestor = scrollView.parent
    while (ancestor != null && ancestor !== this) {
      if (ancestor is ReactScrollView) return false
      ancestor = ancestor.parent
    }
    return ancestor === this
  }
}
