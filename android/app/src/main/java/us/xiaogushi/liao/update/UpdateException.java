package us.xiaogushi.liao.update;

/**
 * 更新模块统一异常（非受检）。所有清单解析、验签、URL 校验等失败都抛出本异常，
 * 由 {@link AppUpdater} 统一捕获并转化为用户提示，保证不崩溃。
 */
public class UpdateException extends RuntimeException {

    public UpdateException(String message) {
        super(message);
    }

    public UpdateException(String message, Throwable cause) {
        super(message, cause);
    }
}
