//
//  PipelineUIImageView.swift
//  NitroImagePipeline
//

import UIKit

/// The `UIImageView` behind `HybridPipelineImageView`. It only reports the two
/// things the loader needs to know: whether the view is in a window, and when
/// its size changes while it is.
final class PipelineUIImageView: UIImageView {
    /// Called with `true` when the view enters a window and `false` when it
    /// leaves one.
    var onWindowChange: ((Bool) -> Void)?
    /// Called when the bounds size changes while the view is in a window.
    var onSizeChange: (() -> Void)?

    private var reportedSize: CGSize = .zero

    init() {
        super.init(image: nil)
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) {
        fatalError("init(coder:) has not been implemented")
    }

    override func didMoveToWindow() {
        super.didMoveToWindow()
        reportedSize = bounds.size
        onWindowChange?(window != nil)
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        guard window != nil, bounds.size != reportedSize else { return }
        reportedSize = bounds.size
        onSizeChange?()
    }
}
